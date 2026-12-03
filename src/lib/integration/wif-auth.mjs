import {SCOPES} from './oauth-preparation.mjs';
export const KC_WIF=Object.freeze({
 audience:'//iam.googleapis.com/projects/954605907262/locations/global/workloadIdentityPools/kidscloset-vercel/providers/vercel',
 serviceAccount:'kidscloset-reader@kidscloset-integration.iam.gserviceaccount.com',
 issuer:'https://oidc.vercel.com/2024118008',
 oidcAudience:'https://vercel.com/2024118008',
 subject:'owner:2024118008:project:relist-studio:environment:preview'
});
const cloudScope='https://www.googleapis.com/auth/cloud-platform';
const tokenType='urn:ietf:params:oauth:token-type:access_token';
export function assertPreviewIdentity(token,now=Date.now()){
 if(typeof token!=='string'||token.length>16384)throw Error('Missing OIDC identity');
 try{
  const parts=token.split('.');if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
  const p=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
  if(p.iss!==KC_WIF.issuer||p.aud!==KC_WIF.oidcAudience||p.sub!==KC_WIF.subject||!Number.isFinite(p.exp)||p.exp<=now/1000||p.nbf>now/1000)throw Error();
 }catch{throw Error('Unexpected Preview OIDC identity');}
 // Claim inspection is only an early reject; Google STS verifies the signature and trust policy.
}
export function createWifTokenProvider({env=process.env,getOidcToken,request,now=Date.now}={}){
 if(typeof window!=='undefined'||env.VERCEL_ENV!=='preview'||env.KC_GOOGLE_READ_APPROVED!=='true'||env.KC_INTEGRATION_MODE!=='READ_ONLY'||typeof getOidcToken!=='function'||typeof request!=='function')throw Error('Preview read-only authentication disabled');
 let cached,expires=0,pending;
 return async function accessToken(){
  if(cached&&now()<expires)return cached;
  if(!pending)pending=(async()=>{
   const oidc=await getOidcToken();assertPreviewIdentity(oidc,now());
   const sts=await request('https://sts.googleapis.com/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({audience:KC_WIF.audience,grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',requested_token_type:tokenType,subject_token_type:'urn:ietf:params:oauth:token-type:jwt',subject_token:oidc,scope:cloudScope})});
   if(typeof sts?.access_token!=='string'||!sts.access_token||sts.token_type?.toLowerCase()!=='bearer')throw Error('Invalid STS response');
   const result=await request('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+KC_WIF.serviceAccount+':generateAccessToken',{method:'POST',headers:{Authorization:'Bearer '+sts.access_token,'Content-Type':'application/json'},body:JSON.stringify({scope:env.KC_DRIVE_IMAGE_READ_APPROVED==='true'?[SCOPES[0],'https://www.googleapis.com/auth/drive.readonly']:SCOPES,lifetime:'600s'})});
   const exp=Date.parse(result?.expireTime);
   if(typeof result?.accessToken!=='string'||!result.accessToken||!Number.isFinite(exp)||exp<=now()+60000||exp>now()+660000)throw Error('Invalid service account response');
   cached=result.accessToken;expires=exp-60000;return cached;
  })().finally(()=>{pending=undefined;});
  return pending;
 };
}
