import sharp from 'sharp';
import {NextRequest,NextResponse} from 'next/server';
import {createServerSupabase} from '@/lib/supabase/server';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
import {createPreviewReader,KC_BRANCH} from '@/lib/integration/preview-reader.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"};
export async function GET(req:NextRequest){
 const fail=(status:number,error:string)=>NextResponse.json({error},{status,headers});
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||process.env.KC_DRIVE_IMAGE_READ_APPROVED!=='true'||process.env.KC_INTEGRATION_MODE!=='READ_ONLY'||process.env.KC_GOOGLE_READ_APPROVED!=='true')return fail(404,'Image unavailable');
 if(req.headers.get('sec-fetch-site')==='cross-site')return fail(403,'Access denied');
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return fail(401,'Authentication required');
  if(!isInventoryUserAllowed(data.user))return fail(403,'Access denied');
  const code=req.nextUrl.searchParams.get('code')||'';
  if(!/^\d{1,12}-C\d{1,12}-\d{3}$/.test(code))return fail(400,'Invalid code');
  const reader=createPreviewReader({getOidcToken:async()=>{const token=req.headers.get('x-vercel-oidc-token');if(!token)throw Error('Missing identity');return token;}});
  const image=await reader.readImage(code);
  const bytes=await sharp(image.bytes,{limitInputPixels:40000000,failOn:'error'}).rotate().resize({width:960,height:960,fit:'inside',withoutEnlargement:true}).jpeg({quality:72}).toBuffer();
  if(bytes.length>1048576) return fail(503,'Image unavailable');
  return new NextResponse(new Uint8Array(bytes),{status:200,headers:{...headers,'Content-Type':'image/jpeg','Content-Disposition':'inline'}});
 }catch{return fail(503,'Image unavailable');}
}
