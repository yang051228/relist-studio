import {createHash,randomUUID} from 'node:crypto';
const SHEET='1GQV-EspFlLENfb2kQ2PlTukmztWhcq8-xK17PJQPEOE';
const FOLDER='10IGPJ6RZBshbPWuKY8bJbUCO9UJzKDca';
const BASE='https://sheets.googleapis.com/v4/spreadsheets/'+SHEET;
const DRIVE='https://www.googleapis.com/drive/v3';
const FIELDS='id,name,parents,trashed,appProperties,sha256Checksum,mimeType';
const columns=new Set('AEFGHIJKLMNOQRSU'.split(''));
const codePattern=/^(0|[1-9]\d{0,5})-C\d{3}-\d{3}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=b=>createHash('sha256').update(b).digest('hex');
// Access tokens must be issued by a server-side human-user OAuth provider,
// not supplied by a browser. Existing read-only WIF credentials remain separate.
// All mutation callers must hold the durable registration journal lease.
export function createGoogleOnboardingWriter({getUserAccessToken,consumeBudget,assertLease,env=process.env,fetcher=globalThis.fetch}={}){
 if(typeof window!=='undefined'||env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='feat/kidscloset-safe-onboarding'||env.KC_GOOGLE_WRITE_APPROVED!=='true'||env.KC_GOOGLE_WRITER_MODE!=='USER_OAUTH'||typeof getUserAccessToken!=='function'||typeof consumeBudget!=='function'||typeof assertLease!=='function')throw Error('Google writer disabled');
 async function request(url,options={}){
  await assertLease();
  await consumeBudget();
  const token=await getUserAccessToken();
  if(typeof token!=='string'||!token||/[\r\n]/.test(token))throw Error('Missing authorized Google identity');
  const response=await fetcher(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Google request failed; reconcile before retry');
  return response.json();
 }
 async function readRows(){
  const range=encodeURIComponent("'2. 온보딩'!A5:Z1017");
  const data=await request(BASE+'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE');
  const values=data.values;
  if(!Array.isArray(values)||values[0]?.[0]!=='상품번호'||values[0]?.[4]!=='카테고리'||values[0]?.[20]!=='태그부착여부'||values.length>1013)throw Error('Sheet layout changed');
  return Array.from({length:1012},(_,i)=>values[i+1]??[]);
 }
 async function readPhotos(){
  const photos=[];let pageToken;const seen=new Set();
  do{
   const query=new URLSearchParams({q:"'"+FOLDER+"' in parents and trashed = false",fields:'nextPageToken,files('+FIELDS+')',pageSize:'1000'});
   if(pageToken)query.set('pageToken',pageToken);
   const data=await request(DRIVE+'/files?'+query);
   if(!Array.isArray(data.files))throw Error('Invalid Drive response');
   for(const f of data.files){
    if(!f.id||!f.parents?.includes(FOLDER)||seen.has(f.id)||f.trashed)throw Error('Unverified Drive listing');
    seen.add(f.id);
    photos.push({id:f.id,name:f.name,requestId:f.appProperties?.kcRequestId,sha256:f.sha256Checksum});
   }
   pageToken=data.nextPageToken;
   if(photos.length>5000||seen.size>5000)throw Error('Drive listing limit');
   if(pageToken&&data.files.length===0)throw Error('Incomplete Drive listing');
  }while(pageToken);
  return photos;
 }
 return {
  async readSnapshot(){return {rows:await readRows(),photos:await readPhotos()};},
  async createPhotoOnce({reservation,photoBytes}){
   if(!codePattern.test(reservation?.code??'')||!uuid.test(reservation.requestId??'')||reservation.photoFilename!==reservation.code+'.jpg'||!Buffer.isBuffer(photoBytes)||photoBytes.length<1||photoBytes.length>1048576||digest(photoBytes)!==reservation.photoSha256)throw Error('Invalid photo reservation');
   const existing=await readPhotos();
   if(existing.some(f=>f.name===reservation.photoFilename))throw Error('Photo already exists; reconcile');
   const boundary='kc_'+randomUUID().replace(/-/g,'');
   const metadata={name:reservation.photoFilename,mimeType:'image/jpeg',parents:[FOLDER],appProperties:{kcRequestId:reservation.requestId}};
   const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: image/jpeg\r\n\r\n'),photoBytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
   const query=new URLSearchParams({uploadType:'multipart',fields:FIELDS});
   const f=await request('https://www.googleapis.com/upload/drive/v3/files?'+query,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
   if(!f.id||f.name!==metadata.name||!f.parents?.includes(FOLDER)||f.appProperties?.kcRequestId!==reservation.requestId||f.sha256Checksum!==reservation.photoSha256)throw Error('Photo verification incomplete');
   return f.id;
  },
  async writeVerifiedBlankRow(plan){
   if(plan?.state!=='sheet_pending'||!codePattern.test(plan.code??'')||!Number.isInteger(plan.rowNumber)||plan.rowNumber<6||plan.rowNumber>1017||!Array.isArray(plan.updates)||plan.valueInputOption!=='RAW')throw Error('Invalid sheet write plan');
   const used=new Set();
   for(const u of plan.updates){
    const m=/^'2\. 온보딩'!([A-Z])(\d+)$/.exec(u.range);
    const v=u.values?.[0]?.[0];
    if(!m||!columns.has(m[1])||Number(m[2])!==plan.rowNumber||used.has(m[1])||u.values.length!==1||u.values[0].length!==1||!['string','number'].includes(typeof v)||(typeof v==='number'&&!Number.isFinite(v))||(m[1]==='A'&&v!==plan.code))throw Error('Unsafe cell write');
    used.add(m[1]);
   }
   if(!['A','E','G','Q','S','U'].every(k=>used.has(k)))throw Error('Incomplete cell write');
   const rows=await readRows(),row=rows[plan.rowNumber-6];
   if(rows.some(r=>String(r[0]??'').trim()===plan.code)||!row||Array.from({length:26},(_,i)=>i).some(i=>![1,21,23].includes(i)&&row[i]!==undefined&&row[i]!==null&&row[i]!==''))throw Error('Sheet row no longer empty');
   // Google Sheets has no compare-and-set for these values. Manual edits must
   // be paused during registration; the journal serializes application writers.
   const result=await request(BASE+'/values:batchUpdate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({valueInputOption:'RAW',data:plan.updates})});
   if(result.totalUpdatedCells!==plan.updates.length)throw Error('Sheet verification incomplete');
  }
 };
}
