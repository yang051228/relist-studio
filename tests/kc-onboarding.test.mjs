import test from 'node:test';
import assert from 'node:assert/strict';
import {nextCode,validateDraft,saveMockItem} from '../src/lib/integration/onboarding.mjs';
const draft={category:'상의',grade:'우수',care:'불필요',tag:true,photo:true,measurements:{length:41,shoulder:29,chest:36,sleeve:35}};
test('next number uses maximum not count',()=>assert.equal(nextCode('9','C999',['9-C999-001','9-C999-008','8-C999-999']),'9-C999-009'));
test('invalid identifiers and overflow blocked',()=>{assert.throws(()=>nextCode('x','C999',[]));assert.throws(()=>nextCode('9','C999',['9-C999-999']));});
test('all measurements and confirmations required',()=>{assert.equal(validateDraft(draft).length,41);assert.throws(()=>validateDraft({...draft,tag:false}));assert.throws(()=>validateDraft({...draft,measurements:{length:41}}));});
test('continuous session keeps box and prevents duplicate codes',()=>{const s={box:'9',customer:'C999',items:[]};const a=saveMockItem(s,draft,['9-C999-005']);const b=saveMockItem(a,draft,['9-C999-005']);assert.equal(b.items[1].code,'9-C999-007');assert.equal(s.items.length,0);});

import {planOnboarding} from '../src/lib/integration/onboarding-plan.mjs';
const planInput={rows:[['9-C999-008']],photos:[{name:'9-C999-10.jpg'}],box:'9',customer:'C999',draft,confirmedSize:'110',brand:'테스트'};
test('live onboarding plan includes orphan photos and normalizes suffixes',()=>{const p=planOnboarding(planInput);assert.equal(p.code,'9-C999-011');assert.equal(p.photoFilename,'9-C999-011.jpg');assert.equal(p.cells.H,41);assert.equal(p.written,false);assert.equal(p.reserved,false);for(const c of ['B','V','X','Y'])assert.ok(!(c in p.cells));});
test('onboarding plan blocks invalid size, ambiguous filenames and missing measurements',()=>{assert.throws(()=>planOnboarding({...planInput,confirmedSize:'invalid'}));assert.throws(()=>planOnboarding({...planInput,photos:[{name:'9-C999-unknown.jpg'}]}));assert.throws(()=>planOnboarding({...planInput,draft:{...draft,measurements:{length:41}}}));});
test('bottom measurements map to lower garment columns only',()=>{const p=planOnboarding({...planInput,draft:{...draft,category:'하의',measurements:{length:54,waist:23,rise:21,thigh:20}}});assert.equal(p.cells.L,54);assert.equal(p.cells.M,23);assert.equal(p.cells.N,21);assert.equal(p.cells.O,20);assert.ok(!('H' in p.cells));});

import {parseCollectionPairs,assertCollectionPair} from '../src/lib/integration/collection.mjs';
test('collection mapping projects identifiers only and supports blank rows',()=>{const p=parseCollectionPairs([['수거 번호','고객 번호'],[1,'C001'],[],[2,'C001','ignored']]);assert.deepEqual(p,[{box:'1',customer:'C001'},{box:'2',customer:'C001'}]);assert.doesNotThrow(()=>assertCollectionPair(p,'2','C001'));assert.throws(()=>assertCollectionPair(p,'2','C002'));});
test('collection mapping fails closed for changed headers, malformed or duplicate boxes',()=>{for(const values of [[['wrong','고객 번호']],[['수거 번호','고객 번호'],[1,'bad']],[['수거 번호','고객 번호'],[1,'C001'],[1,'C001']]])assert.throws(()=>parseCollectionPairs(values));});

import {reservationPayload,reserveOnboarding} from '../src/lib/integration/onboarding-reservation.mjs';
const reservationArgs={owner:'00000000-0000-4000-8000-000000000001',requestId:'00000000-0000-4000-8000-000000000002',plan:planOnboarding(planInput),photoBytes:Buffer.from('synthetic photo')};
const reservationEnv={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feat/kidscloset-safe-onboarding',KC_INTEGRATION_MODE:'READ_ONLY',KC_ONBOARDING_RESERVATION_APPROVED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://zylbqpnrgrfkbqpakovw.supabase.co',KC_SUPABASE_SECRET_KEY:'sb_secret_fixture_not_real'};
test('reservation fingerprint remains stable when candidate serial changes, not when photo or details change',()=>{
 const a=reservationPayload(reservationArgs);
 const code='9-C999-012',plan={...reservationArgs.plan,code,photoFilename:code+'.jpg',cells:{...reservationArgs.plan.cells,A:code}};
 const b=reservationPayload({...reservationArgs,plan});
 assert.equal(a.p_fingerprint,b.p_fingerprint);assert.equal(b.p_floor,11);
 assert.notEqual(a.p_fingerprint,reservationPayload({...reservationArgs,photoBytes:Buffer.from('different')}).p_fingerprint);
 assert.notEqual(a.p_fingerprint,reservationPayload({...reservationArgs,plan:{...plan,cells:{...plan.cells,F:'changed'}}}).p_fingerprint);
});
test('reservation RPC is explicit, scoped and updates all code references',async()=>{
 let calls=0;
 const fetcher=async(url,options)=>{calls++;assert.equal(url,reservationEnv.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/rpc/kc_reserve_onboarding');assert.equal(options.method,'POST');assert.equal(options.redirect,'error');assert.equal(JSON.parse(options.body).p_floor,10);return Response.json('9-C999-013');};
 const result=await reserveOnboarding({...reservationArgs,env:reservationEnv,fetcher});
 assert.equal(calls,1);assert.equal(result.code,'9-C999-013');assert.equal(result.cells.A,result.code);assert.equal(result.photoFilename,result.code+'.jpg');assert.equal(result.reserved,true);assert.equal(result.written,false);
});
test('disabled reservation never contacts database; invalid response fails closed',async()=>{
 for(const env of [{...reservationEnv,VERCEL_ENV:'production'},{...reservationEnv,KC_ONBOARDING_RESERVATION_APPROVED:'false'},{...reservationEnv,NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}]){
  await assert.rejects(reserveOnboarding({...reservationArgs,env,fetcher:()=>{assert.fail('unexpected request')}}),/disabled/);
 }
 await assert.rejects(reserveOnboarding({...reservationArgs,env:reservationEnv,fetcher:async()=>Response.json('8-C999-013')}),/Invalid reservation response/);
 assert.throws(()=>reservationPayload({...reservationArgs,photoBytes:Buffer.alloc(1048577)}));
});

import {createHash} from 'node:crypto';
import {buildWritePlan} from '../src/lib/integration/onboarding-write-plan.mjs';
import {executeOnboardingWrite} from '../src/lib/integration/onboarding-write-coordinator.mjs';
function writeFixture(){
 const photoBytes=Buffer.from('synthetic image');
 const reservation={...planOnboarding(planInput),reserved:true,requestId:'00000000-0000-4000-8000-000000000010',photoSha256:createHash('sha256').update(photoBytes).digest('hex')};
 const rows=[['existing'],['','formula'],['','formula']],photos=[];
 let intent=null,active=false,completed=false,photoCalls=0,sheetCalls=0;
 const writer={
  readSnapshot:async()=>({rows,photos}),
  createPhotoOnce:async()=>{photoCalls++;photos.push({id:'fixture-photo',name:reservation.photoFilename,requestId:reservation.requestId,sha256:reservation.photoSha256});},
  writeVerifiedBlankRow:async plan=>{sheetCalls++;for(const [k,v] of Object.entries(reservation.cells))rows[plan.rowNumber-6][k.charCodeAt(0)-65]=v;}
 };
 const journal={withExclusiveLease:async(_,fn)=>{assert.equal(active,false);active=true;try{return await fn({assertActive:async()=>assert.ok(active),getPendingIntent:async()=>intent,recordIntent:async kind=>{assert.equal(intent,null);intent=kind;},resolveIntent:async kind=>{assert.equal(intent,kind);intent=null;},markComplete:async()=>{completed=true;}});}finally{active=false;}}};
 return {reservation,photoBytes,writer,journal,rows,photos,stats:()=>({intent,completed,photoCalls,sheetCalls})};
}
test('write plan preserves existing rows and formula columns; rejects duplicates and unidentified photos',()=>{
 const f=writeFixture();const p=buildWritePlan(f);assert.equal(p.rowNumber,7);assert.equal(p.state,'photo_pending');assert.equal(p.valueInputOption,'RAW');
 assert.ok(p.updates.every(u=>!["'2. 온보딩'!B7","'2. 온보딩'!V7","'2. 온보딩'!X7"].includes(u.range)));
 assert.throws(()=>buildWritePlan({...f,photos:[{name:f.reservation.photoFilename}]}),/ownership/);
 assert.throws(()=>buildWritePlan({...f,rows:[[f.reservation.code],[f.reservation.code]]}),/Duplicate/);
 assert.throws(()=>buildWritePlan({...f,rows:[['occupied']]}),/empty row/);
});
test('coordinator registers once and repeated request performs no additional writes',async()=>{
 const f=writeFixture();assert.equal((await executeOnboardingWrite(f)).state,'complete');assert.equal((await executeOnboardingWrite(f)).state,'complete');
 assert.deepEqual(f.stats(),{intent:null,completed:true,photoCalls:1,sheetCalls:1});assert.equal(f.rows[1][1],'formula');
});
test('photo committed but response lost: reconcile before registering sheet',async()=>{
 const f=writeFixture();const original=f.writer.createPhotoOnce;f.writer.createPhotoOnce=async x=>{await original(x);throw Error('lost response');};
 await assert.rejects(executeOnboardingWrite(f),/lost response/);assert.equal(f.stats().intent,'photo');
 assert.equal((await executeOnboardingWrite(f)).state,'complete');assert.equal(f.stats().photoCalls,1);assert.equal(f.stats().sheetCalls,1);
});
test('unverified external write stops rather than issuing duplicate mutation',async()=>{
 const f=writeFixture();f.writer.createPhotoOnce=async()=>{throw Error('unknown outcome');};
 await assert.rejects(executeOnboardingWrite(f),/unknown outcome/);await assert.rejects(executeOnboardingWrite(f),/reconciliation required/);
 assert.equal(f.stats().sheetCalls,0);
});
test('sheet committed but response lost: subsequent reconciliation does not repeat sheet write',async()=>{
 const f=writeFixture();const original=f.writer.writeVerifiedBlankRow;f.writer.writeVerifiedBlankRow=async x=>{await original(x);throw Error('lost sheet response');};
 await assert.rejects(executeOnboardingWrite(f),/lost sheet response/);assert.equal(f.stats().intent,'sheet');
 assert.equal((await executeOnboardingWrite(f)).state,'complete');assert.equal(f.stats().photoCalls,1);assert.equal(f.stats().sheetCalls,1);
});
test('coordinator blocks mismatched image before any external write',async()=>{
 const f=writeFixture();await assert.rejects(executeOnboardingWrite({...f,photoBytes:Buffer.from('wrong')}),/Photo hash mismatch/);
 assert.equal(f.stats().photoCalls,0);
});
