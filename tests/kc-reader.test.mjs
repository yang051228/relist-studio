import test from 'node:test';
import assert from 'node:assert/strict';
import {HEADERS, LIMITS, validatePhotos, createBudget, mockSnapshot, refuseExternalWrite, createGoogleReader} from '../src/lib/integration/reader.mjs';
const env={KC_INTEGRATION_MODE:'READ_ONLY',KC_GOOGLE_READ_APPROVED:'true',KC_GOOGLE_CLIENT_ID:'fake',KC_GOOGLE_CLIENT_SECRET:'fake',KC_GOOGLE_REFRESH_TOKEN:'fake',KC_SHEET_ID:'mock_sheet_123',KC_FOLDER_ID:'mock_folder_123'};
const json=x=>new Response(JSON.stringify(x));
test('default closed',()=>assert.throws(()=>createGoogleReader({env:{}})));
test('external writes denied',()=>{for(const mode of ['READ_ONLY','TEST_WRITE','PRODUCTION','MOCK']) assert.throws(()=>refuseExternalWrite(mode,'drive'));});
test('fixture isolated and matches',()=>{const a=mockSnapshot();assert.equal(a.matches[0].status,'matched');assert.equal(a.matches[1].status,'missing');a.rows[0][0]='changed';assert.notEqual(mockSnapshot().rows[0][0],'changed');});
test('photo limits',()=>{validatePhotos([{type:'image/jpeg',size:300000}]);for(const p of [[{type:'image/jpeg',size:LIMITS.maxBytes+1}],[{type:'text/html',size:10}],[],Array(3).fill({type:'image/jpeg',size:10})])assert.throws(()=>validatePhotos(p));});
test('budget and reset',()=>{let now=0;const take=createBudget(()=>now);for(let i=0;i<20;i++)take();assert.throws(take);now=60000;take();});
test('sheet and drive restricted GET, token reused, private customer removed',async()=>{const calls=[];const transport=async(url,opt)=>{calls.push([url,opt]);if(url.includes('oauth2'))return json({access_token:'fake-token',expires_in:3600});if(url.includes('sheets'))return json({values:[HEADERS,['99-C999-001','private']]});return json({files:[{id:'mock_file_123',name:'99-C999-001',mimeType:'image/jpeg',parents:[env.KC_FOLDER_ID]}]});};const r=createGoogleReader({env,transport,budget:()=>{}});assert.equal((await r.readSheet())[0][1],'');assert.equal((await r.listPhotos()).length,1);assert.equal(calls.length,3);assert.equal(calls[1][1].method,'GET');assert.equal(calls[2][1].method,'GET');assert.ok(new URL(calls[2][0]).searchParams.get('q').includes(env.KC_FOLDER_ID));});
test('schema drift rejected',async()=>{const r=createGoogleReader({env,budget:()=>{},transport:async u=>json(u.includes('oauth2')?{access_token:'fake',expires_in:3600}:{values:[['wrong']]})});await assert.rejects(r.readSheet(),/schema/);});
test('pagination and foreign folder denied',async()=>{let count=0;const r=createGoogleReader({env,budget:()=>{},transport:async u=>u.includes('oauth2')?json({access_token:'fake',expires_in:3600}):++count===1?json({files:[],nextPageToken:'next'}):json({files:[{id:'mock_file_123',name:'x',mimeType:'image/jpeg',parents:['wrong']}]})});await assert.rejects(r.listPhotos(),/Unexpected/);assert.equal(count,2);});
test('429 no retry',async()=>{let count=0;const r=createGoogleReader({env,budget:()=>{},transport:async()=>{count++;return new Response('rate limited',{status:429});}});await assert.rejects(r.readSheet(),/429/);assert.equal(count,1);});

import {createSafeMockReader} from '../src/lib/integration/safe-reader.mjs';
test('shared quota denial prevents any upstream transport',async()=>{
 let calls=0;const r=createSafeMockReader({env,transport:async()=>{calls++;return json({});},execute:async()=>false});
 await assert.rejects(r.readSnapshot(),/budget/);assert.equal(calls,0);
});
test('shared quota outage also prevents upstream transport',async()=>{
 let calls=0;const r=createSafeMockReader({env,transport:async()=>{calls++;return json({});},execute:async()=>{throw Error('DB offline');}});
 await assert.rejects(r.readSnapshot(),/DB offline/);assert.equal(calls,0);
});
test('each upstream call consumes shared quota and concurrent snapshots coalesce',async()=>{
 let calls=0,takes=0;
 const r=createSafeMockReader({env,execute:async op=>{assert.equal(op,'acquire_quota');takes++;return true;},transport:async u=>{calls++;return json(u.includes('oauth2')?{access_token:'fake',expires_in:3600}:u.includes('sheets')?{values:[HEADERS,['99-C999-001','private']]}:{files:[]});}});
 const [a,b]=await Promise.all([r.readSnapshot(),r.readSnapshot()]);assert.deepEqual(a,b);assert.equal(takes,3);assert.equal(calls,3);assert.equal(a.rows[0][1],'');await r.readSnapshot();assert.equal(calls,3);
});
test('live transport rejected even if approval flag set',()=>assert.throws(()=>createSafeMockReader({env,transport:globalThis.fetch,execute:async()=>true}),/Synthetic/));
test('shared reservation validates response and rejects nonfixture boxes',async()=>{
 const r=createSafeMockReader({env,transport:async()=>json({}),execute:async()=> '99-C999-003'});
 const requestId='00000000-0000-0000-0000-000000000001';
 assert.equal(await r.reserve({box:99,customer:'C999',requestId}),'99-C999-003');
 await assert.rejects(r.reserve({box:1,customer:'C999',requestId}),/Invalid/);
});

import {SCOPES,prepareMockConsent,validateMockCallback,verifyGrantedScopes} from '../src/lib/integration/oauth-preparation.mjs';
test('OAuth preparation uses read-only scopes and PKCE without exposing verifier',()=>{const x=prepareMockConsent({clientId:'synthetic-client',redirectUri:'https://example.invalid/oauth/callback',ownerId:'mock-owner',now:0});const u=new URL(x.url);assert.equal(u.searchParams.get('scope'),SCOPES.join(' '));assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.ok(!x.url.includes(x.pending.verifier));});
test('OAuth callback rejects wrong owner, state and expired attempt',()=>{const x=prepareMockConsent({clientId:'synthetic-client',redirectUri:'https://example.invalid/oauth/callback',ownerId:'mock-owner',now:0});const args={pending:x.pending,state:x.pending.state,ownerId:'mock-owner',now:1};assert.equal(validateMockCallback(args),true);for(const bad of [{ownerId:'other'},{state:'bad'},{now:600000}])assert.throws(()=>validateMockCallback({...args,...bad}));});
test('OAuth rejects broad or missing scopes and live credentials',()=>{assert.equal(verifyGrantedScopes(SCOPES.join(' ')),true);assert.throws(()=>verifyGrantedScopes(SCOPES[0]));assert.throws(()=>verifyGrantedScopes(SCOPES.join(' ')+' https://www.googleapis.com/auth/drive'));assert.throws(()=>prepareMockConsent({clientId:'real',redirectUri:'https://example.invalid/oauth/callback',ownerId:'mock-owner'}));});

import {createMockConsentStore} from '../src/lib/integration/oauth-preparation.mjs';
test('OAuth state can be consumed only once and wrong owner does not consume it',()=>{
 const store=createMockConsentStore({now:()=>100});
 const {url}=store.begin('mock-owner');const state=new URL(url).searchParams.get('state');
 assert.throws(()=>store.consume({state,ownerId:'wrong'}));
 assert.match(store.consume({state,ownerId:'mock-owner'}).verifier,/^[A-Za-z0-9_-]{43}$/);
 assert.throws(()=>store.consume({state,ownerId:'mock-owner'}));
});
test('OAuth pending cap and expiry cleanup',()=>{
 let time=0;const store=createMockConsentStore({now:()=>time});
 const state=new URL(store.begin('mock-owner').url).searchParams.get('state');
 for(let i=1;i<10;i++)store.begin('mock-owner');
 assert.throws(()=>store.begin('mock-owner'),/Too many/);
 time=600000;assert.throws(()=>store.consume({state,ownerId:'mock-owner'}));
 assert.ok(store.begin('mock-owner').url);
});

import {createCredentialCipher} from '../src/lib/integration/credential-cipher.mjs';
test('credential encryption uses fresh nonce and binds owner and purpose',()=>{
 const c=createCredentialCipher({key:Buffer.alloc(32,7),keyId:'test'});
 const a=c.seal('synthetic-secret','mock-owner','refresh-token'),b=c.seal('synthetic-secret','mock-owner','refresh-token');
 assert.notEqual(a.iv,b.iv);assert.equal(c.open(a,'mock-owner','refresh-token'),'synthetic-secret');
 assert.ok(!JSON.stringify(a).includes('synthetic-secret'));
 assert.throws(()=>c.open(a,'other','refresh-token'));assert.throws(()=>c.open(a,'mock-owner','oauth-verifier'));
});
test('credential cipher denies altered ciphertext, wrong keys and malformed envelopes',()=>{
 const c=createCredentialCipher({key:Buffer.alloc(32,7),keyId:'test'}),a=c.seal('fixture','mock-owner','oauth-verifier');
 const wrong=createCredentialCipher({key:Buffer.alloc(32,8),keyId:'test'});
 assert.throws(()=>wrong.open(a,'mock-owner','oauth-verifier'));
 const b=Buffer.from(a.body,'base64url');b[0]^=1;
 for(const patch of [{body:b.toString('base64url')},{tag:'bad'},{version:2},{keyId:'other'}])assert.throws(()=>c.open({...a,...patch},'mock-owner','oauth-verifier'));
 assert.throws(()=>createCredentialCipher({key:Buffer.alloc(16),keyId:'test'}));
});

import {createEncryptedMockConsent} from '../src/lib/integration/encrypted-consent.mjs';
test('encrypted consent stores only hashed state and encrypted verifier, consumes once',async()=>{
 const records=new Map(),cipher=createCredentialCipher({key:Buffer.alloc(32,7),keyId:'test'});
 const store={insert:async r=>{records.set(r.stateHash,r);return true;},consume:async({stateHash,ownerId,now})=>{const r=records.get(stateHash);if(!r||r.ownerId!==ownerId||r.expires<=now)return null;records.delete(stateHash);return r;},saveCredential:async()=>true};
 const flow=createEncryptedMockConsent({cipher,store,now:()=>100});const {url}=await flow.begin('mock-owner');const state=new URL(url).searchParams.get('state');const stored=JSON.stringify([...records.values()]);assert.ok(!stored.includes(state));
 const results=await Promise.allSettled([flow.consume({ownerId:'mock-owner',state}),flow.consume({ownerId:'mock-owner',state})]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok(!stored.includes(results.find(x=>x.status==='fulfilled').value.verifier));
});
test('credential storage rejects broader scopes and plaintext token exposure',async()=>{
 const saved=[],cipher=createCredentialCipher({key:Buffer.alloc(32,7),keyId:'test'});
 const flow=createEncryptedMockConsent({cipher,store:{insert:async()=>true,consume:async()=>null,saveCredential:async r=>{saved.push(r);return true;}}});
 const req={ownerId:'mock-owner',refreshToken:'fixture-secret',grantedScopes:SCOPES.join(' ')};
 await assert.rejects(flow.saveSyntheticCredential({...req,grantedScopes:SCOPES[0]}));await assert.rejects(flow.saveSyntheticCredential({...req,ownerId:'other'}));assert.equal(saved.length,0);
 assert.deepEqual(await flow.saveSyntheticCredential(req),{saved:true});assert.ok(!JSON.stringify(saved).includes(req.refreshToken));assert.equal(cipher.open(saved[0].envelope,'mock-owner','refresh-token'),req.refreshToken);
});

import {KC_WIF,createWifTokenProvider} from '../src/lib/integration/wif-auth.mjs';
const wifEnv={VERCEL_ENV:'preview',KC_GOOGLE_READ_APPROVED:'true',KC_INTEGRATION_MODE:'READ_ONLY',KC_SHEET_ID:'mock_sheet_123',KC_FOLDER_ID:'mock_folder_123'};
function fixtureOidc(patch={}){
 const payload={iss:KC_WIF.issuer,aud:KC_WIF.oidcAudience,sub:KC_WIF.subject,exp:Math.floor(Date.now()/1000)+600,...patch};
 return ['eyJhbGciOiJSUzI1NiJ9',Buffer.from(JSON.stringify(payload)).toString('base64url'),'fixture'].join('.');
}
test('WIF token exchange and bounded inventory reads use one shared budget',async()=>{
 const calls=[];let budget=0;
 const transport=async(url,opt)=>{
  calls.push({url,opt});
  if(url.includes('sts.googleapis.com')){assert.equal(opt.body.get('audience'),KC_WIF.audience);return json({access_token:'fixture-sts',token_type:'Bearer'});}
  if(url.includes('iamcredentials.googleapis.com')){assert.equal(opt.headers.Authorization,'Bearer fixture-sts');assert.deepEqual(JSON.parse(opt.body).scope,SCOPES);return json({accessToken:'fixture-read',expireTime:new Date(Date.now()+600000).toISOString()});}
  assert.equal(opt.method,'GET');assert.equal(opt.headers.Authorization,'Bearer fixture-read');
  return json(url.includes('sheets.googleapis.com')?{values:[HEADERS,['99-C999-001','private']]}:{files:[]});
 };
 const reader=createGoogleReader({env:wifEnv,transport,getOidcToken:async()=>fixtureOidc(),budget:async()=>{budget++;}});
 const [a,b]=await Promise.all([reader.readSnapshot(),reader.readSnapshot()]);
 assert.deepEqual(a,b);assert.equal(a.rows[0][1],'');assert.equal(calls.length,4);assert.equal(budget,4);
 assert.ok(calls.every(c=>c.opt.redirect==='error'));
});
test('WIF rejects production, foreign subject, wrong audience and expired tokens before transport',async()=>{
 let calls=0;const request=async()=>{calls++;throw Error('unexpected');};
 assert.throws(()=>createWifTokenProvider({env:{...wifEnv,VERCEL_ENV:'production'},getOidcToken:async()=>fixtureOidc(),request}));
 for(const patch of [{sub:KC_WIF.subject.replace('preview','production')},{aud:'foreign'},{iss:'https://example.invalid'},{exp:1}]){
  const token=createWifTokenProvider({env:wifEnv,getOidcToken:async()=>fixtureOidc(patch),request});await assert.rejects(token(),/identity/);
 }
 assert.equal(calls,0);
});
test('WIF quota denial stops all external traffic and live transport stays blocked',async()=>{
 let calls=0;const reader=createGoogleReader({env:wifEnv,getOidcToken:async()=>fixtureOidc(),transport:async()=>{calls++;return json({});},budget:async()=>{throw Error('quota denied');}});
 await assert.rejects(reader.readSnapshot(),/quota denied/);assert.equal(calls,0);
 assert.throws(()=>createGoogleReader({env:wifEnv,getOidcToken:async()=>fixtureOidc()}),/Live transport disabled/);
});
test('WIF failed STS exchange cannot proceed to service account token',async()=>{
 let calls=0;const provider=createWifTokenProvider({env:wifEnv,getOidcToken:async()=>fixtureOidc(),request:async()=>{calls++;return {error:'invalid_grant'};}});
 await assert.rejects(provider(),/Invalid STS/);assert.equal(calls,1);
});

import {createInventoryEndpoint} from '../src/lib/integration/inventory-endpoint.mjs';
import {createPreviewReader,KC_BRANCH,KC_SHEET,KC_FOLDER} from '../src/lib/integration/preview-reader.mjs';
const pilotId='00000000-0000-0000-0000-000000000001';
const previewEnv={...wifEnv,VERCEL_GIT_COMMIT_REF:KC_BRANCH,KC_INVENTORY_ALLOWED_USER_IDS:pilotId,NEXT_PUBLIC_SUPABASE_URL:'https://zylbqpnrgrfkbqpakovw.supabase.co',KC_SUPABASE_SECRET_KEY:'sb_secret_fixture'};
test('inventory access fails closed before constructing reader',async()=>{
 let reads=0;const createReader=()=>{reads++;throw Error('unexpected');};
 for(const [env,user,status] of [[{...previewEnv,VERCEL_ENV:'production'},{id:pilotId},404],[{...previewEnv,VERCEL_GIT_COMMIT_REF:'main'},{id:pilotId},404],[previewEnv,null,401],[previewEnv,{id:'other'},403],[previewEnv,{id:pilotId,is_anonymous:true},403],[{...previewEnv,KC_INVENTORY_ALLOWED_USER_IDS:''},{id:pilotId},403]]){
  const run=createInventoryEndpoint({env,authenticate:async()=>user,createReader});assert.equal((await run()).status,status);
 }
 assert.equal(reads,0);
});
test('preview reader obtains quota before each Google operation and keeps secret out of Google headers',async()=>{
 let quota=0,google=0;
 const reader=createPreviewReader({env:previewEnv,getOidcToken:async()=>fixtureOidc(),fetcher:async(url,opt)=>{
  if(url.includes('/rest/v1/rpc/')){quota++;assert.equal(opt.headers.apikey,'sb_secret_fixture');return json(true);}
  google++;assert.equal(quota,google);assert.ok(!JSON.stringify(opt.headers).includes('sb_secret_fixture'));
  if(url.includes('sts.googleapis.com'))return json({access_token:'fixture-sts',token_type:'Bearer'});
  if(url.includes('iamcredentials.googleapis.com'))return json({accessToken:'fixture-read',expireTime:new Date(Date.now()+600000).toISOString()});
  assert.equal(opt.method,'GET');
  if(url.includes('sheets.googleapis.com')){assert.ok(url.includes(KC_SHEET));return json({values:[HEADERS,['99-C999-001','private']]});}
  assert.ok(new URL(url).searchParams.get('q').includes(KC_FOLDER));return json({files:[]});
 }});
 const snapshot=await reader.readSnapshot();assert.equal(snapshot.rows[0][1],'');assert.equal(google,4);
});
test('preview reader quota outage prevents Google requests',async()=>{
 let calls=0;
 const reader=createPreviewReader({env:previewEnv,getOidcToken:async()=>fixtureOidc(),fetcher:async(url)=>{calls++;assert.ok(url.includes('/rest/v1/rpc/'));return json(false);}});
 await assert.rejects(reader.readSnapshot(),/Shared quota denied/);assert.equal(calls,1);
});
test('inventory endpoint returns projected data only and suppresses upstream errors',async()=>{
 const run=createInventoryEndpoint({env:previewEnv,authenticate:async()=>({id:pilotId}),createReader:()=>({readSnapshot:async()=>({rows:[['99-C999-001','private']],photos:[]})})});
 const r=await run();assert.equal(r.status,200);assert.equal(r.body.summary.total,1);assert.ok(!JSON.stringify(r.body).includes('private'));
 const fail=createInventoryEndpoint({env:previewEnv,authenticate:async()=>({id:pilotId}),createReader:()=>{throw Error('secret fixture');}});
 assert.deepEqual(await fail(),{status:503,body:{error:'Inventory unavailable'}});
});
