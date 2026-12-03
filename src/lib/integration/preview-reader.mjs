import {normalizeProductCode,matchInventory} from './safety.mjs';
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
 const permittedImages=new Map();
 const transport=async(url,opt)=>{
  const u=new URL(url);
  const allowed=(opt.method==='POST'&&(url==='https://sts.googleapis.com/v1/token'||url==='https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/kidscloset-reader@kidscloset-integration.iam.gserviceaccount.com:generateAccessToken'))||(opt.method==='GET'&&u.protocol==='https:'&&((u.host==='sheets.googleapis.com'&&u.pathname.startsWith('/v4/spreadsheets/'+KC_SHEET+'/values/'))||(u.host==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&u.searchParams.get('q')?.startsWith("'"+KC_FOLDER+"' in parents and trashed = false"))));
  const imageAllowed=env.KC_DRIVE_IMAGE_READ_APPROVED==='true'&&opt.method==='GET'&&u.origin==='https://www.googleapis.com'&&u.search==='?alt=media'&&permittedImages.has(u.pathname);
  if(!allowed&&!imageAllowed)throw Error('External operation denied');
  return fetcher(url,{...opt,redirect:'error',cache:'no-store'});
 };
 const reader=createGoogleReader({env:{...env,KC_SHEET_ID:KC_SHEET,KC_FOLDER_ID:KC_FOLDER},transport,budget,getOidcToken});
 return Object.freeze({...reader,readImage:async(code)=>{
  if(env.KC_DRIVE_IMAGE_READ_APPROVED!=='true')throw Error('Image reads disabled');
  const {rows,photos}=await reader.readSnapshot();
  const canonical=normalizeProductCode(code);
  if(!canonical||canonical!==code)throw Error('Invalid code');
  const matches=matchInventory(rows.map(r=>normalizeProductCode(r[0])??''),photos);
  const match=matches.find(m=>m.code===canonical);
  if(!match||match.status!=='matched')throw Error('Image unavailable');
  const photo=photos.find(p=>p.id===match.fileId);
  if(!photo||!Number.isSafeInteger(Number(photo.size))||Number(photo.size)<1||Number(photo.size)>8*1024*1024)throw Error('Image exceeds safe limit');
  const path='/drive/v3/files/'+photo.id;
  permittedImages.set(path,photo.mimeType);
  try{
   const token=await reader.imageAccessToken();
   await budget();
   const res=await transport('https://www.googleapis.com'+path+'?alt=media',{method:'GET',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
   if(!res.ok||!res.body||res.headers.get('content-type')?.split(';')[0]!==photo.mimeType||Number(res.headers.get('content-length'))>8*1024*1024)throw Error('Image unavailable');
   const stream=res.body.getReader(),chunks=[];let size=0;
   try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024)throw Error('Image exceeds safe limit');chunks.push(value);}}finally{await stream.cancel().catch(()=>{});}
   if(!size)throw Error('Empty image');
   return {bytes:Buffer.concat(chunks),mimeType:photo.mimeType};
  }finally{permittedImages.delete(path);}
 }});

}
