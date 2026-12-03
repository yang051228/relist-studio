import {NextRequest,NextResponse} from 'next/server';
import {createServerSupabase} from '@/lib/supabase/server';
import {KC_BRANCH} from '@/lib/integration/preview-reader.mjs';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const SUPABASE='https://zylbqpnrgrfkbqpakovw.supabase.co';
const canonical=(v:unknown):v is string=>typeof v==='string'&&/^(0|[1-9]\d{0,5})-C\d{3}-\d{3}$/.test(v)&&!v.endsWith('-000');
const validText=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&Array.from(v).length<=max;
function validContent(v:unknown){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==3)return false;
 const c=v as Record<string,unknown>;
 if(!Array.isArray(c.title_candidates)||c.title_candidates.length!==3||!c.title_candidates.every(t=>validText(t,80))||!validText(c.full_post_text,8000)||!Array.isArray(c.photo_captions)||c.photo_captions.length<1||c.photo_captions.length>4)return false;
 const seen=new Set<number>();
 for(const p of c.photo_captions){
  if(!p||typeof p!=='object'||Object.keys(p).length!==3||!Number.isInteger(p.image_index)||p.image_index<0||p.image_index>=c.photo_captions.length||seen.has(p.image_index)||!validText(p.headline,24)||!validText(p.detail,24)||/[\r\n]/.test(p.headline+p.detail)||p.headline.trim()===p.detail.trim())return false;
  seen.add(p.image_index);
 }
 return true;
}
async function handle(req:NextRequest,save:boolean){
 const fail=(status:number,error:string)=>NextResponse.json({error},{status,headers});
 const secret=process.env.KC_SUPABASE_SECRET_KEY;
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||process.env.KC_INTEGRATION_MODE!=='READ_ONLY'||process.env.KC_SALES_QUEUE_APPROVED!=='true'||process.env.KC_SALES_COPY_APPROVED!=='true'||process.env.NEXT_PUBLIC_SUPABASE_URL!==SUPABASE||!secret?.startsWith('sb_secret_'))return fail(404,'콘텐츠 저장 기능이 아직 활성화되지 않았습니다.');
 if(save&&(req.headers.get('origin')!==req.nextUrl.origin||req.headers.get('sec-fetch-site')==='cross-site'))return fail(403,'접근 권한이 없습니다.');
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return fail(401,'로그인이 필요합니다.');
  if(!isInventoryUserAllowed(data.user))return fail(403,'접근 권한이 없습니다.');
  let code:unknown=req.nextUrl.searchParams.get('code'),revision:number|null=null,content:unknown=null;
  if(save){
   const length=Number(req.headers.get('content-length'));
   if(!Number.isSafeInteger(length)||length<1||length>50000)return fail(413,'콘텐츠 용량을 확인하세요.');
   if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'지원하지 않는 요청입니다.');
   let input;try{input=await req.json();}catch{return fail(400,'요청 형식을 확인하세요.');}
   if(!input||!Number.isInteger(input.revision)||input.revision<0||input.revision>=2147483647||!validContent(input.content))return fail(400,'문구 및 수정 버전을 확인하세요.');
   code=input.code;revision=input.revision;content=input.content;
  }
  if(!canonical(code))return fail(400,'상품번호를 확인하세요.');
  const response=await fetch(SUPABASE+'/rest/v1/rpc/kc_sales_copy',{method:'POST',headers:{apikey:secret,'Content-Type':'application/json'},body:JSON.stringify({p_owner:data.user.id,p_action:save?'save':'read',p_code:code,p_revision:revision,p_content:content}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok){if(response.status===400)return fail(409,'판매 대상 또는 수정 버전이 변경됐습니다. 기존 내용을 복사하고 다시 조회하세요.');return fail(503,'콘텐츠 저장 결과를 확인하지 못했습니다. 다시 조회하세요.');}
  const draft=await response.json();
  if(!draft||!Number.isInteger(draft.revision)||draft.revision<0||(draft.revision===0?draft.content!==null:!validContent(draft.content))||(save&&draft.revision!==(revision??-1)+1))return fail(503,'콘텐츠 응답을 확인하지 못했습니다.');
  return NextResponse.json({code,revision:draft.revision,content:draft.content},{headers});
 }catch{return fail(503,'콘텐츠를 조회하거나 저장하지 못했습니다.');}
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);
