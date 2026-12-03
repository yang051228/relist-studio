import {parseCollectionPairs} from './collection.mjs';
import {createWifTokenProvider} from './wif-auth.mjs';
import { assertMockWrite, matchInventory } from './safety.mjs';
import { createSnapshotCache } from './recovery.mjs';

export const HEADERS = Object.freeze(['상품번호','고객 이름','드라이브','상품명','카테고리','브랜드','등급\n(브랜드·디자인·상태)','총장','어깨','가슴','팔길이','총장','허리','밑위','허벅지','실측여부','사이즈','설명','케어여부','촬영여부','태그부착여부','온보딩상태','업로드 여부','가격','판매상태','비고']);
export const LIMITS = Object.freeze({ requests: 20, windowMs: 60000, maxBytes: 1048576, maxPhotos: 2, maxPages: 10, maxResponseBytes: 2097152 });
export function validatePhotos(photos) {
  if (!Array.isArray(photos) || !photos.length || photos.length > LIMITS.maxPhotos) throw new Error('Invalid photo count');
  for (const p of photos) if (!p || !['image/jpeg','image/png','image/webp'].includes(p.type) || !Number.isSafeInteger(p.size) || p.size < 1 || p.size > LIMITS.maxBytes) throw new Error('Invalid photo size or type');
}
export function createBudget(now = Date.now) {
  let times = [];
  return () => {
    const t = now();
    times = times.filter(v => t-v < LIMITS.windowMs);
    if (times.length >= LIMITS.requests) throw new Error('Request budget exhausted');
    times.push(t);
  };
}
// Live calls remain disabled until a durable shared limiter and isolated deployment are reviewed.
const sharedBudget = createBudget();
const fixtureRows = [['99-C999-001','','완료','','상의','테스트 브랜드','우수',40,29,34,35],['99-C999-002','','미완료','','하의']];
const fixturePhotos = [{id:'mock-photo-1',name:'99-C999-1(판매완료).jpg',mimeType:'image/jpeg',size:'300000'}];
export function mockSnapshot() {
  const rows = structuredClone(fixtureRows), photos = structuredClone(fixturePhotos);
  return {rows,photos,matches:matchInventory(rows.map(r=>r[0]),photos)};
}
export function refuseExternalWrite(mode, target) { assertMockWrite(mode,target); }
const idPattern = /^[A-Za-z0-9_-]{10,200}$/;
async function boundedJson(response) {
  if (!response.ok || !response.body) throw new Error('Google request failed: '+response.status);
  if (Number(response.headers.get('content-length')) > LIMITS.maxResponseBytes) throw new Error('Response too large');
  const reader = response.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > LIMITS.maxResponseBytes) throw new Error('Response too large');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(()=>{}); }
}
export function createGoogleReader({env = process.env, transport = fetch, budget = sharedBudget, getOidcToken} = {}) {
  if (typeof window !== 'undefined') throw new Error('Server only');
  if (transport === fetch) throw new Error('Live transport disabled pending shared quota and OAuth review');
  if (env.KC_INTEGRATION_MODE !== 'READ_ONLY' || env.KC_GOOGLE_READ_APPROVED !== 'true') throw new Error('Live reads disabled');
  const {KC_GOOGLE_CLIENT_ID:clientId, KC_GOOGLE_CLIENT_SECRET:secret, KC_GOOGLE_REFRESH_TOKEN:refresh, KC_SHEET_ID:sheet, KC_FOLDER_ID:folder} = env;
  if ((!getOidcToken && (!clientId || !secret || !refresh)) || !idPattern.test(sheet || '') || !idPattern.test(folder || '')) throw new Error('Missing integration configuration');
  let token, expiry=0, pending;
  async function request(url, options) {
    await budget();
    return boundedJson(await transport(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)}));
  }
  const wif = getOidcToken ? createWifTokenProvider({env,getOidcToken,request}) : null;
  async function accessToken() {
    if(wif) return wif();
    if (token && Date.now() < expiry) return token;
    if (!pending) pending = (async()=>{
      const data = await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refresh,grant_type:'refresh_token'})});
      if (typeof data.access_token !== 'string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in <= 60) throw new Error('Invalid token response');
      token=data.access_token; expiry=Date.now()+Math.min(data.expires_in-60,3600)*1000;
      return token;
    })().finally(()=>{pending=undefined;});
    return pending;
  }
  async function get(url) { return request(url,{method:'GET',headers:{Authorization:'Bearer '+await accessToken()}}); }
  async function readSheet() {
    const range=encodeURIComponent("'2. 온보딩'!A5:Z1017");
    const data=await get('https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE');
    const values=data.values;
    if (!Array.isArray(values) || !Array.isArray(values[0]) || HEADERS.some((h,i)=>String(values[0][i]??'').replace(/\s/g,'')!==h.replace(/\s/g,''))) throw new Error('Sheet schema changed');
    return values.slice(1).filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&r[0].trim()).map(r=>{const copy=r.slice(0,26);copy[1]='';return copy;});
  }
  async function readCollectionPairs() {
    const range=encodeURIComponent("'1. 수거'!A4:B1017");
    const data=await get('https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values/'+range+'?valueRenderOption=UNFORMATTED_VALUE');
    return parseCollectionPairs(data.values);
  }
  async function listPhotos() {
    const files=[]; let pageToken; const seen=new Set();
    for(let i=0;i<LIMITS.maxPages;i++){
      const url=new URL('https://www.googleapis.com/drive/v3/files');
      url.search=new URLSearchParams({q:"'"+folder+"' in parents and trashed = false and (mimeType = 'image/jpeg' or mimeType = 'image/png' or mimeType = 'image/webp')",fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,size,parents)',pageSize:'100',...(pageToken?{pageToken}:{})}).toString();
      const data=await get(url.toString());
      if(data.incompleteSearch || !Array.isArray(data.files)) throw new Error('Incomplete Drive listing');
      for(const f of data.files) {
        if (!f.parents?.includes(folder) || !idPattern.test(f.id||'') || typeof f.name!=='string' || !['image/jpeg','image/png','image/webp'].includes(f.mimeType)) throw new Error('Unexpected Drive file');
        files.push({id:f.id,name:f.name,mimeType:f.mimeType,size:f.size});
      }
      if(!data.nextPageToken) return files;
      if(seen.has(data.nextPageToken)) throw new Error('Repeated page token');
      seen.add(data.nextPageToken); pageToken=data.nextPageToken;
    }
    throw new Error('Drive page limit reached');
  }
  return Object.freeze({readSheet,readCollectionPairs,listPhotos,imageAccessToken:async()=>{if(!wif||env.KC_DRIVE_IMAGE_READ_APPROVED!=='true')throw Error('Image access disabled');return accessToken();},readSnapshot:createSnapshotCache(async()=>{const rows=await readSheet();const photos=await listPhotos();return {rows,photos,matches:matchInventory(rows.map(r=>r[0]),photos)};})});
}
