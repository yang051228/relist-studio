import {NextRequest,NextResponse} from 'next/server';
import {createServerSupabase} from '@/lib/supabase/server';
import {createPreviewReader,KC_BRANCH} from '@/lib/integration/preview-reader.mjs';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
import {inventoryView} from '@/lib/integration/inventory.mjs';
import {normalizeProductCode} from '@/lib/integration/safety.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const SUPABASE='https://zylbqpnrgrfkbqpakovw.supabase.co';
const canonical=(v:unknown):v is string=>typeof v==='string'&&/^(0|[1-9]\d{0,5})-C\d{3}-\d{3}$/.test(v)&&!v.endsWith('-000');
async function handle(req:NextRequest,mutate:boolean){
 const fail=(status:number,error:string)=>NextResponse.json({error},{status,headers});
 const secret=process.env.KC_SUPABASE_SECRET_KEY;
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||process.env.KC_INTEGRATION_MODE!=='READ_ONLY'||process.env.KC_GOOGLE_READ_APPROVED!=='true'||process.env.KC_SALES_QUEUE_APPROVED!=='true'||process.env.NEXT_PUBLIC_SUPABASE_URL!==SUPABASE||!secret?.startsWith('sb_secret_'))return fail(404,'공유 판매 목록이 아직 활성화되지 않았습니다.');
 if(mutate&&(req.headers.get('origin')!==req.nextUrl.origin||req.headers.get('sec-fetch-site')==='cross-site'))return fail(403,'접근 권한이 없습니다.');
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return fail(401,'로그인이 필요합니다.');
  if(!isInventoryUserAllowed(data.user))return fail(403,'접근 권한이 없습니다.');
  let action='list',code:string|null=null;
  if(mutate){
   const length=Number(req.headers.get('content-length'));
   if(!Number.isSafeInteger(length)||length<1||length>512)return fail(413,'요청 용량을 확인하세요.');
   if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'지원하지 않는 요청입니다.');
   const input=await req.json();
   if(!input||!['select','remove'].includes(input.action)||!canonical(input.code))return fail(400,'상품번호 또는 요청을 확인하세요.');
   action=input.action;code=input.code;
   if(action==='select'){
    const reader=createPreviewReader({getOidcToken:async()=>{const token=req.headers.get('x-vercel-oidc-token');if(!token)throw Error('Missing identity');return token;}});
    const snapshot=await reader.readSnapshot();
    const {items}=inventoryView(snapshot.rows,snapshot.photos);
    const found=items.filter(i=>normalizeProductCode(i.code)===code);
    if(found.length!==1||found[0].status!=='matched'||found[0].saleStatus.trim()!=='')return fail(409,'판매 대상 조건을 다시 확인하세요.');
   }
  }
  const response=await fetch(SUPABASE+'/rest/v1/rpc/kc_sales_queue',{method:'POST',headers:{apikey:secret,'Content-Type':'application/json'},body:JSON.stringify({p_owner:data.user.id,p_action:action,p_code:code}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)return fail(503,'공유 목록 변경을 확인하지 못했습니다. 목록을 다시 조회하세요.');
  const codes=await response.json();
  if(!Array.isArray(codes)||codes.length>30||!codes.every(canonical)||new Set(codes).size!==codes.length)return fail(503,'공유 목록 응답이 올바르지 않습니다.');
  return NextResponse.json({codes},{headers});
 }catch{return fail(503,'판매 준비 목록을 조회하거나 변경하지 못했습니다.');}
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);
