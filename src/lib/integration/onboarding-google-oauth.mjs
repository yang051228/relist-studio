// Server only. Never accept Google tokens or OAuth credentials from a browser.
// The existing WIF reader remains unchanged.
export function createGoogleUserTokenProvider({env=process.env,fetcher=globalThis.fetch}={}){
 if(typeof window!=='undefined'||env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='feat/kidscloset-safe-onboarding'||env.KC_GOOGLE_WRITE_APPROVED!=='true'||env.KC_GOOGLE_WRITER_MODE!=='USER_OAUTH')throw Error('Google OAuth writer disabled');
 const clientId=env.KC_GOOGLE_OAUTH_CLIENT_ID;
 const secret=env.KC_GOOGLE_OAUTH_CLIENT_SECRET;
 const refreshToken=env.KC_GOOGLE_OAUTH_REFRESH_TOKEN;
 const expectedSubject=env.KC_GOOGLE_OAUTH_EXPECTED_SUB;
 if(!clientId?.endsWith('.apps.googleusercontent.com')||!secret||!refreshToken||!/^\d{10,30}$/.test(expectedSubject??''))throw Error('Google OAuth credentials not configured');
 const required=['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/drive'];
 let cached=null,flight=null;
 async function obtain(){
  const response=await fetcher('https://oauth2.googleapis.com/token',{
   method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refreshToken,grant_type:'refresh_token'}),
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw Error('Google authorization unavailable');
  const data=await response.json();
  const scopes=new Set(typeof data.scope==='string'?data.scope.split(/\s+/):[]);
  if(typeof data.access_token!=='string'||!data.access_token||/[\r\n]/.test(data.access_token)||String(data.token_type).toLowerCase()!=='bearer'||!Number.isFinite(data.expires_in)||data.expires_in<120||data.expires_in>7200||!required.every(s=>scopes.has(s)))throw Error('Google OAuth scope or token mismatch');
  const identity=await fetcher('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+data.access_token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!identity.ok)throw Error('Google identity verification failed');
  const user=await identity.json();
  if(user.sub!==expectedSubject)throw Error('Google account mismatch');
  cached={token:data.access_token,expires:Date.now()+(data.expires_in-90)*1000};
  return cached.token;
 }
 return async function getUserAccessToken(){
  if(cached&&cached.expires>Date.now())return cached.token;
  if(!flight)flight=obtain().finally(()=>{flight=null;});
  return flight;
 };
}
