import {NextRequest,NextResponse} from 'next/server';
import {createServerSupabase} from '@/lib/supabase/server';
import {isInventoryUserAllowed} from '@/lib/integration/inventory-endpoint.mjs';
import {createGoogleUserTokenProvider} from '@/lib/integration/onboarding-google-oauth.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(req:NextRequest){
 const out=(status:number,body:object)=>NextResponse.json(body,{status,headers});
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='feat/kidscloset-safe-onboarding'||process.env.KC_GOOGLE_READ_APPROVED!=='true'||process.env.KC_OAUTH_PREFLIGHT_APPROVED!=='true')return out(404,{error:'인증 검증 비활성화'});
 try{
  const supabase=await createServerSupabase();
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)return out(401,{error:'로그인 필요'});
  if(!isInventoryUserAllowed(data.user))return out(403,{error:'접근 제한'});
  const checks={
   KC_GOOGLE_OAUTH_CLIENT_ID:!!process.env.KC_GOOGLE_OAUTH_CLIENT_ID?.endsWith('.apps.googleusercontent.com'),
   KC_GOOGLE_OAUTH_CLIENT_SECRET:!!process.env.KC_GOOGLE_OAUTH_CLIENT_SECRET,
   KC_GOOGLE_OAUTH_REFRESH_TOKEN:!!process.env.KC_GOOGLE_OAUTH_REFRESH_TOKEN,
   KC_GOOGLE_OAUTH_EXPECTED_SUB:/^\d{10,30}$/.test(process.env.KC_GOOGLE_OAUTH_EXPECTED_SUB??'')
  };
  const invalid=Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>key);
  if(invalid.length)return out(503,{diagnostic:'CREDENTIAL_FORMAT',invalid,googleWrites:0});
  const provider=createGoogleUserTokenProvider({env:{...process.env,KC_GOOGLE_WRITE_APPROVED:'true',KC_GOOGLE_WRITER_MODE:'USER_OAUTH'}});
  const token=await provider();
  const opts={headers:{Authorization:'Bearer '+token},cache:'no-store' as const,redirect:'error' as const,signal:AbortSignal.timeout(10000)};
  const sheet=await fetch('https://sheets.googleapis.com/v4/spreadsheets/1GQV-EspFlLENfb2kQ2PlTukmztWhcq8-xK17PJQPEOE?fields=spreadsheetId',opts);
  const folder=await fetch('https://www.googleapis.com/drive/v3/files/10IGPJ6RZBshbPWuKY8bJbUCO9UJzKDca?fields=id,mimeType,capabilities(canAddChildren)&supportsAllDrives=true',opts);
  const f=folder.ok?await folder.json():null;
  const ready=sheet.ok&&f?.mimeType==='application/vnd.google-apps.folder'&&f?.capabilities?.canAddChildren===true;
  return out(ready?200:409,{identityVerified:true,sheetReadable:sheet.ok,folderReadable:folder.ok,folderCanAddChildren:f?.capabilities?.canAddChildren===true,ready,googleWrites:0});
  }catch(e){
  const reason=e instanceof Error?e.message:'';
  const known:Record<string,string>={
   'Google OAuth writer disabled':'PREVIEW_GATE',
   'Google OAuth credentials not configured':'CREDENTIAL_FORMAT',
   'Google authorization unavailable':'TOKEN_REJECTED',
   'Google OAuth scope or token mismatch':'TOKEN_SCOPE_OR_FORMAT',
   'Google identity verification failed':'USERINFO_REJECTED',
   'Google account mismatch':'ACCOUNT_MISMATCH'
  };
  return out(503,{error:'Google 인증 또는 접근 검증 실패',diagnostic:known[reason]??'NETWORK_OR_UNEXPECTED',googleWrites:0});
 }
}
