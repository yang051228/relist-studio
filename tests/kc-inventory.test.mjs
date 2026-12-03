import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryView,filterInventory,syntheticInventory} from '../src/lib/integration/inventory.mjs';
import {createGoogleReader} from '../src/lib/integration/reader.mjs';
test('393 synthetic products, 392 matches',()=>{const {rows,photos}=syntheticInventory();const v=inventoryView(rows,photos);assert.equal(v.items.length,393);assert.equal(v.items.filter(x=>x.status==='matched').length,392);assert.equal(v.items.filter(x=>x.status==='missing').length,1);});
test('normalized duplicate and orphan',()=>{const v=inventoryView([['99-C999-001'],['99-C999-1']],[{id:'a',name:'99-C999-001'},{id:'b',name:'99-C999-002'}]);assert.ok(v.items.every(x=>x.status==='ambiguous'));assert.equal(v.unmatched.length,1);});
test('search and pagination',()=>{const {rows,photos}=syntheticInventory();const v=inventoryView(rows,photos);assert.equal(filterInventory(v.items).items.length,24);assert.equal(filterInventory(v.items,{status:'missing'}).total,1);assert.equal(filterInventory(v.items,{query:'99-C999-001'}).total,1);});
test('live transport blocked even with approval',()=>assert.throws(()=>createGoogleReader({env:{KC_INTEGRATION_MODE:'READ_ONLY',KC_GOOGLE_READ_APPROVED:'true'}}),/Live transport disabled/));

import {toggleSelection,salesQueue,prepareSalesDraft} from '../src/lib/integration/sales-selection.mjs';
test('only explicitly selected items can prepare sales photos',()=>{const f=syntheticInventory(),{items}=inventoryView(f.rows,f.photos);const code=items[0].code;assert.throws(()=>prepareSalesDraft(items,[],code));const selected=toggleSelection(items,[],code);assert.equal(salesQueue(items,selected).length,1);assert.deepEqual(prepareSalesDraft(items,selected,code),{code,category:items[0].category,brand:items[0].brand,size:items[0].size,stage:'awaiting_sales_photos',aiCalls:0});assert.deepEqual(toggleSelection(items,selected,code),[]);assert.throws(()=>prepareSalesDraft(items,[],code));});
test('missing, sold and duplicate items are excluded from sales preparation',()=>{const f=syntheticInventory(),{items}=inventoryView(f.rows,f.photos);const item=items[0];assert.throws(()=>toggleSelection(items,[],items.at(-1).code));for(const saleStatus of ['판매완료','판매 중','published'])assert.throws(()=>toggleSelection([{...item,saleStatus}],[],item.code));assert.throws(()=>toggleSelection([item,item],[],item.code));assert.deepEqual(salesQueue([{...item,saleStatus:'sold'}],[item.code]),[]);});
test('selection cap and stale selection guard',()=>{const f=syntheticInventory(),{items}=inventoryView(f.rows,f.photos);let selected=[];for(const item of items.slice(0,30))selected=toggleSelection(items,selected,item.code);assert.throws(()=>toggleSelection(items,selected,items[30].code));assert.equal(salesQueue(items.slice(1),selected).length,29);});

import {recoverSelection,encodeSelection,validateSalesPhotos} from '../src/lib/integration/sales-selection.mjs';
test('selection recovery excludes stale items and expires after eight hours',()=>{const f=syntheticInventory(),{items}=inventoryView(f.rows,f.photos);const codes=items.slice(0,2).map(x=>x.code);const raw=encodeSelection(items,codes,100);assert.deepEqual(recoverSelection(items,raw,101),codes);assert.deepEqual(recoverSelection(items,raw,28800100),[]);assert.deepEqual(recoverSelection([{...items[0],saleStatus:'sold'},...items.slice(1)],raw,101),codes.slice(1));});
test('selection recovery rejects malformed or oversized data',()=>{const f=syntheticInventory(),{items}=inventoryView(f.rows,f.photos);for(const raw of ['broken','x'.repeat(4097),JSON.stringify({version:1,expires:1000,codes:Array(31).fill(items[0].code)}),JSON.stringify({version:2,expires:1000,codes:[items[0].code]})])assert.deepEqual(recoverSelection(items,raw,0),[]);});
test('sales photo count, MIME and compressed size limits',()=>{const good={type:'image/jpeg',size:1048576};assert.equal(validateSalesPhotos(Array(4).fill(good)),true);for(const bad of [[],Array(5).fill(good),[{...good,size:1048577}],[{...good,size:0}],[{...good,type:'image/png'}]])assert.throws(()=>validateSalesPhotos(bad));});

import {assertSalesGenerationAllowed} from '../src/lib/integration/sales-generation-guard.mjs';
const salesFixture=()=>({ownerId:'mock-owner',item:{ownerId:'mock-owner',code:'99-C999-001',status:'matched',saleStatus:'available'},selection:{ownerId:'mock-owner',productCode:'99-C999-001',active:true},photos:[{id:'fake-photo',ownerId:'mock-owner',productCode:'99-C999-001',purpose:'sales',role:'full',mimeType:'image/jpeg',size:1000}]});
test('server sales guard requires verified active selection and matching ownership',()=>{const f=salesFixture();assert.equal(assertSalesGenerationAllowed(f),true);for(const patch of [{selection:null},{selection:{...f.selection,active:false}},{ownerId:'other'},{selection:{...f.selection,productCode:'other'}},{item:{...f.item,saleStatus:'sold'}}])assert.throws(()=>assertSalesGenerationAllowed({...f,...patch}));});
test('server sales guard rejects identification photos, foreign photos and missing full shot',()=>{const f=salesFixture();for(const photos of [[],[{...f.photos[0],purpose:'identification'}],[{...f.photos[0],ownerId:'other'}],[{...f.photos[0],role:'detail'}],[{...f.photos[0],size:1048577}],[f.photos[0],f.photos[0]]])assert.throws(()=>assertSalesGenerationAllowed({...f,photos}));});

import {createMockSalesExecutor} from '../src/lib/integration/mock-sales-executor.mjs';
function executorFixture(){
 const snapshot=salesFixture();snapshot.item.revision=1;snapshot.selection.revision=1;snapshot.photos[0].digest='a'.repeat(64);
 const claims=new Set(),finished=[];let calls=0;
 const deps={load:async()=>structuredClone(snapshot),claim:async({key})=>{if(claims.has(key))return false;claims.add(key);return true;},generate:async()=>{calls++;return {full_post_text:'가상 판매글'};},finish:async x=>{finished.push(x);return true;}};
 return {snapshot,deps,finished,calls:()=>calls,request:{ownerId:'mock-owner',code:'99-C999-001'}};
}
test('concurrent synthetic generation calls generator only once',async()=>{const f=executorFixture(),run=createMockSalesExecutor(f.deps);const result=await Promise.all(Array.from({length:20},()=>run(f.request)));assert.equal(f.calls(),1);assert.equal(result.filter(x=>x.status==='complete').length,1);assert.equal(result.filter(x=>x.status==='duplicate').length,19);});
test('unselected item and claim outage never invoke generator',async()=>{const f=executorFixture();f.snapshot.selection.active=false;await assert.rejects(createMockSalesExecutor(f.deps)(f.request));f.snapshot.selection.active=true;await assert.rejects(createMockSalesExecutor({...f.deps,claim:async()=>{throw Error('offline');}})(f.request));assert.equal(f.calls(),0);});
test('selection cancellation before generation prevents invocation',async()=>{const f=executorFixture();const run=createMockSalesExecutor({...f.deps,claim:async()=>{f.snapshot.selection.active=false;return true;}});assert.equal((await run(f.request)).status,'uncertain');assert.equal(f.calls(),0);assert.equal(f.finished[0].status,'uncertain');});
test('revision change during generation prevents result publication',async()=>{const f=executorFixture();const run=createMockSalesExecutor({...f.deps,generate:async()=>{f.snapshot.item.revision++;return {full_post_text:'stale'};}});assert.equal((await run(f.request)).status,'uncertain');assert.equal(f.finished.some(x=>x.status==='complete'),false);});
test('ambiguous generator failure is not automatically retried',async()=>{const f=executorFixture();let attempts=0;const run=createMockSalesExecutor({...f.deps,generate:async()=>{attempts++;throw Error('timeout');}});assert.equal((await run(f.request)).status,'uncertain');assert.equal((await run(f.request)).status,'duplicate');assert.equal(attempts,1);});

import {buildKidsclosetCopyPrompt} from '../src/lib/integration/copy-prompt.mjs';
import {createMockCopyFlow} from '../src/lib/integration/mock-copy-flow.mjs';
test('shared copy prompt retains confirmed price and seller preferences',()=>{
 const p=buildKidsclosetCopyPrompt({category:'상의',brand:'테스트',price:20000,measurements:{length:41}},{tone_of_voice:'다정한 문체',shipping_info:'테스트 배송',sample_posts:['문체 예시'],use_emoji:false});
 for(const s of ['20,000원','다정한 문체','테스트 배송','문체 예시','사용하지 않음','최대 24자','가격은 입력값만 사용'])assert.ok(p.includes(s));
 assert.ok(buildKidsclosetCopyPrompt({category:'상의'},null).includes('가격 미정'));
});
test('guarded copy flow sends only selected sales photo metadata and rejects invalid PR',async()=>{
 const f=executorFixture();f.snapshot.product={ownerId:'mock-owner',code:f.request.code,category:'상의'};let calls=0;
 const run=createMockCopyFlow({...f.deps,model:async({prompt,photos})=>{calls++;assert.ok(prompt.includes('키즈클로젯'));assert.equal(photos.length,1);assert.equal(photos[0].role,'full');return {title_candidates:['가','나','다'],photo_captions:[{image_index:0,headline:'귀여운 단추',detail:'은은한 색감'}],full_post_text:'가상 판매글'};}});
 assert.equal((await run(f.request)).status,'complete');assert.equal((await run(f.request)).status,'duplicate');assert.equal(calls,1);
 const g=executorFixture();g.snapshot.product=f.snapshot.product;const bad=createMockCopyFlow({...g.deps,model:async()=>({title_candidates:['가','나','다'],photo_captions:[{image_index:0,headline:'동일',detail:'동일'}],full_post_text:'가상'})});
 assert.equal((await bad(g.request)).status,'uncertain');assert.equal(g.finished.some(x=>x.status==='complete'),false);
});
