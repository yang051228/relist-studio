import {createGoogleReader} from './reader.mjs';
export const KC_BRANCH='feat/kidscloset-safe-onboarding';
export const KC_SHEET='1GQV-EspFlLENfb2kQ2PlTukmztWhcq8-xK17PJQPEOE';
export const KC_FOLDER='10IGPJ6RZBshbPWuKY8bJbUCO9UJzKDca';
const SUPABASE='https://zylbqpnrgrfkbqpakovw.supabase.co';
export function createPreviewReader({env=process.env,fetcher=globalThis.fetch,getOidcToken}={}){
 if(typeof window!=='undefined'||env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||env.KC_INTEGRATION_MODE!=='READ_ONLY'||env.KC_GOOGLE_READ_APPROVED!=='true')throw Error('Preview integration disabled');
 if(env.NEXT_PUBLIC_SUPABASE_URL!==SUPABASE||!env.KC_SUPABASE_SECRET_KEY?.startsWith('sb_secret_')||typeof getOidcToken!=='function')throw Error('Missing server configuration');
 const budget=async()=>{
  const res=await fetcher(SUPABASE+'/rest/v1/rpc/kc_acquire_google_quota',{method:'POST',headers:{apikey:env.KC_SUPABASE_SECRET_KEY,'Content-Type':'application/json'},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!res.ok||await res.json()!==true)throw Error('Shared quota denied');
 };
 const transport=async(url,opt)=>{
  const u=new URL(url);
  const allowed=(opt.method==='POST'&&(url==='https://sts.googleapis.com/v1/token'||url==='https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/kidscloset-reader@kidscloset-integration.iam.gserviceaccount.com:generateAccessToken'))||(opt.method==='GET'&&u.protocol==='https:'&&((u.host==='sheets.googleapis.com'&&u.pathname.startsWith('/v4/spreadsheets/'+KC_SHEET+'/values/'))||(u.host==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&u.searchParams.get('q')?.startsWith("'"+KC_FOLDER+"' in parents and trashed = false"))));
  if(!allowed)throw Error('External operation denied');
  return fetcher(url,{...opt,redirect:'error',cache:'no-store'});
 };
 return createGoogleReader({env:{...env,KC_SHEET_ID:KC_SHEET,KC_FOLDER_ID:KC_FOLDER},transport,budget,getOidcToken});
}
