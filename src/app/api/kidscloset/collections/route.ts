import {NextRequest,NextResponse} from 'next/server';
import {createServerSupabase} from '@/lib/supabase/server';
import {createPreviewReader,KC_BRANCH} from '@/lib/integration/preview-reader.mjs';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(req:NextRequest){
 const fail=(status:number)=>NextResponse.json({error:'수거 정보를 불러올 수 없습니다.'},{status,headers});
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||process.env.KC_INTEGRATION_MODE!=='READ_ONLY'||process.env.KC_GOOGLE_READ_APPROVED!=='true')return fail(404);
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return fail(401);
  if(!isInventoryUserAllowed(data.user))return fail(403);
  const reader=createPreviewReader({getOidcToken:async()=>{const token=req.headers.get('x-vercel-oidc-token');if(!token)throw Error('Missing identity');return token;}});
  return NextResponse.json({pairs:await reader.readCollectionPairs()},{headers});
 }catch{return fail(503);}
}
