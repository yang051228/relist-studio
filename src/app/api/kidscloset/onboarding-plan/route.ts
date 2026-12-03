import {assertCollectionPair} from '@/lib/integration/collection.mjs';
import {NextRequest,NextResponse} from 'next/server';
import sharp from 'sharp';
import {createServerSupabase} from '@/lib/supabase/server';
import {createPreviewReader,KC_BRANCH} from '@/lib/integration/preview-reader.mjs';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
import {planOnboarding} from '@/lib/integration/onboarding-plan.mjs';
import {reserveOnboarding} from '@/lib/integration/onboarding-reservation.mjs';
import {createHash} from 'node:crypto';
import {createRegistrationJournal} from '@/lib/integration/onboarding-journal.mjs';
import {createGoogleOnboardingWriter} from '@/lib/integration/onboarding-google-writer.mjs';
import {createGoogleUserTokenProvider} from '@/lib/integration/onboarding-google-oauth.mjs';
import {executeOnboardingWrite} from '@/lib/integration/onboarding-write-coordinator.mjs';
const writeEnabled=()=>process.env.KC_GOOGLE_WRITE_APPROVED==='true'&&process.env.KC_ONBOARDING_JOURNAL_APPROVED==='true'&&process.env.KC_GOOGLE_WRITER_MODE==='USER_OAUTH'&&process.env.KC_ONBOARDING_RESERVATION_APPROVED==='true';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function POST(req:NextRequest){
 const fail=(status:number,error:string)=>NextResponse.json({error},{status,headers});
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||process.env.KC_INTEGRATION_MODE!=='READ_ONLY'||process.env.KC_GOOGLE_READ_APPROVED!=='true')return fail(404,'현재 환경에서는 등록 준비 기능을 사용할 수 없습니다.');
 if(req.headers.get('origin')!==req.nextUrl.origin||req.headers.get('sec-fetch-site')==='cross-site')return fail(403,'접근 권한이 없습니다.');
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return fail(401,'로그인이 필요합니다.');
  if(!isInventoryUserAllowed(data.user))return fail(403,'접근 권한이 없습니다.');
  const length=Number(req.headers.get('content-length'));
  if(!Number.isSafeInteger(length)||length<1||length>1200000)return fail(413,'요청 용량을 확인하세요.');
  const form=await req.formData();
  const raw=form.get('draft'),photo=form.get('photo');
  if(typeof raw!=='string'||raw.length>4096||!(photo instanceof File)||photo.type!=='image/jpeg'||photo.size<1||photo.size>1048576)return fail(400,'상품정보와 식별 사진을 확인하세요.');
  let input;
  try{input=JSON.parse(raw);}catch{return fail(400,'상품정보 형식을 확인하세요.');}
  if(!input||typeof input!=='object'||typeof input.box!=='string'||typeof input.customer!=='string'||!input.draft||typeof input.draft!=='object')return fail(400,'박스와 상품정보를 확인하세요.');
  const save=input.action==='save';
  const reserve=input.action==='reserve'||save;
  if(save&&!writeEnabled())return fail(503,'실제 등록 기능은 아직 활성화되지 않았습니다.');
  if(input.action!==undefined&&input.action!=='prepare'&&!reserve)return fail(400,'지원하지 않는 요청입니다.');
  if(reserve&&process.env.KC_ONBOARDING_RESERVATION_APPROVED!=='true')return fail(503,'상품번호 예약 기능은 아직 활성화되지 않았습니다.');
  if(reserve&&(typeof input.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestId)))return fail(400,'예약 요청번호를 확인하세요.');
  let photoBytes:Buffer;
  try{
   const image=sharp(Buffer.from(await photo.arrayBuffer()),{limitInputPixels:16000000,failOn:'error'});
   if((await image.metadata()).format!=='jpeg')return fail(400,'JPEG 사진을 선택하세요.');
   photoBytes=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
   if(photoBytes.length>1048576)return fail(413,'압축된 사진 용량을 확인하세요.');
  }catch{return fail(400,'식별 사진을 읽을 수 없습니다.');}
  const reader=createPreviewReader({getOidcToken:async()=>{const token=req.headers.get('x-vercel-oidc-token');if(!token)throw Error('Missing identity');return token;}});
  const pairs=await reader.readCollectionPairs();
  try{assertCollectionPair(pairs,input.box,input.customer);}catch{return fail(422,'수거 번호와 고객번호가 실제 수거 시트와 일치하지 않습니다.');}
  const snapshot=await reader.readSnapshot();
  let plan:ReturnType<typeof planOnboarding>;
  try{
   plan=planOnboarding({rows:snapshot.rows,photos:snapshot.photos,box:input.box,customer:input.customer,draft:{category:input.draft.category,grade:input.draft.grade,care:input.draft.care,tag:input.draft.tag,photo:true,measurements:input.draft.measurements},confirmedSize:input.confirmedSize,brand:input.brand,description:input.description});
  }catch{return fail(422,'박스번호, 고객번호, 실측, 사이즈 또는 기존 상품번호를 확인하세요.');}
  if(reserve){
   try{
    const reserved=await reserveOnboarding({owner:data.user.id,requestId:input.requestId,plan,photoBytes});
    if(save){
     if(input.reservedCode!==reserved.code)return fail(409,'기존 예약번호와 일치하지 않습니다.');
     const registration={...reserved,requestId:input.requestId,photoSha256:createHash('sha256').update(photoBytes).digest('hex')};
     const journal=createRegistrationJournal({owner:data.user.id});
     const getUserAccessToken=createGoogleUserTokenProvider();
     const consumeBudget=async()=>{
      const res=await fetch('https://zylbqpnrgrfkbqpakovw.supabase.co/rest/v1/rpc/kc_acquire_google_quota',{method:'POST',headers:{apikey:process.env.KC_SUPABASE_SECRET_KEY!,'Content-Type':'application/json'},body:'{}',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!res.ok||await res.json()!==true)throw Error('Shared quota denied');
     };
     let assertLease:()=>Promise<void>=async()=>{throw Error('No active registration lease');};
     const writer=createGoogleOnboardingWriter({getUserAccessToken,consumeBudget,assertLease:()=>assertLease()});
     const guardedJournal={withExclusiveLease:async(reservation:Parameters<typeof journal.withExclusiveLease>[0],run:Parameters<typeof journal.withExclusiveLease>[1])=>journal.withExclusiveLease(reservation,async lease=>{assertLease=lease.assertActive;try{return await run(lease);}finally{assertLease=async()=>{throw Error('No active registration lease');};}})};
     const result=await executeOnboardingWrite({reservation:registration,photoBytes,writer,journal:guardedJournal});
     if(result.state!=='complete')return fail(503,'등록 완료를 확인할 수 없습니다.');
     return NextResponse.json({code:reserved.code,reserved:true,written:true,rowNumber:result.rowNumber,photoFilename:reserved.photoFilename,aiCalls:0},{headers});
    }
    return NextResponse.json({...reserved,mode:'READ_ONLY',aiCalls:0,writeAvailable:writeEnabled()},{headers});
   }catch{return fail(503,'번호 예약 결과를 확인할 수 없습니다. 같은 요청번호로 다시 시도하세요.');}
  }
  return NextResponse.json({...plan,mode:'READ_ONLY',aiCalls:0,reservationAvailable:process.env.KC_ONBOARDING_RESERVATION_APPROVED==='true'},{headers});
 }catch{return fail(503,'재고 조회 또는 등록 준비를 완료하지 못했습니다.');}
}
