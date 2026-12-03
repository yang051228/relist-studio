import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeDraft,decodeDraft,TTL,createSnapshotCache} from '../src/lib/integration/recovery.mjs';
const draft={session:{box:'99',customer:'C999',items:[{code:'99-C999-003',photo:'private'}]},category:'상의',grade:'우수',care:'불필요',tag:true,measurements:{length:'41',chest:'36'},photo:'private',token:'secret'};
test('draft roundtrip excludes photos and tokens',()=>{const raw=encodeDraft(draft,100);assert.ok(!raw.includes('private')&&!raw.includes('secret'));const d=decodeDraft(raw,101);assert.equal(d.measurements.length,'41');assert.deepEqual(d.session.items,[{code:'99-C999-003'}]);});
test('expired and malformed drafts rejected',()=>{assert.equal(decodeDraft(encodeDraft(draft,100),100+TTL),null);assert.equal(decodeDraft('{bad',100),null);assert.equal(encodeDraft({...draft,session:{...draft.session,customer:'C001'}}),null);});
test('duplicate restored codes rejected',()=>{const raw=encodeDraft({...draft,session:{...draft.session,items:[{code:'99-C999-003'},{code:'99-C999-003'}]}},100);assert.equal(decodeDraft(raw,101),null);});
test('cache coalesces concurrent reads and isolates values',async()=>{let calls=0;const read=createSnapshotCache(async()=>({count:++calls}));const result=await Promise.all([read(),read(),read()]);assert.equal(calls,1);result[0].count=99;assert.equal((await read()).count,1);});
test('cache refreshes at expiry',async()=>{let time=0,calls=0;const read=createSnapshotCache(async()=>++calls,{ttl:60,now:()=>time});assert.equal(await read(),1);time=59;assert.equal(await read(),1);time=60;assert.equal(await read(),2);});
test('failed loads are not cached',async()=>{let calls=0;const read=createSnapshotCache(async()=>{if(++calls===1)throw Error('failed');return calls;});await assert.rejects(read(),/failed/);assert.equal(await read(),2);});

test('restores new details and completed item metadata without image data',()=>{
 const item={code:'99-C999-003',category:'상의',grade:'우수',care:'불필요',tag:true,measurements:{length:41},brand:'테스트',color:'아이보리',features:'니트',confirmedSize:'110',photo:'private'};
 const raw=encodeDraft({...draft,session:{...draft.session,items:[item]},brand:'테스트',color:'아이보리',features:'니트',confirmedSize:'110'},100);
 const out=decodeDraft(raw,101);
 assert.equal(out.confirmedSize,'110');assert.equal(out.brand,'테스트');assert.equal(out.session.items[0].confirmedSize,'110');assert.equal(out.session.items[0].measurements.length,'41');assert.equal(out.session.items[0].photo,undefined);
});
test('legacy recovery defaults new fields and rejects oversized input',()=>{
 const raw=encodeDraft(draft,100);const out=decodeDraft(raw,101);
 assert.equal(out.brand,'');assert.equal(out.confirmedSize,'');assert.equal(decodeDraft('x'.repeat(1000001),101),null);
});
