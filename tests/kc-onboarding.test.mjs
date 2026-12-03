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
