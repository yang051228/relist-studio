import test from 'node:test';
import assert from 'node:assert/strict';
import {nextCode,validateDraft,saveMockItem} from '../src/lib/integration/onboarding.mjs';
const draft={category:'상의',grade:'우수',care:'불필요',tag:true,photo:true,measurements:{length:41,shoulder:29,chest:36,sleeve:35}};
test('next number uses maximum not count',()=>assert.equal(nextCode('9','C999',['9-C999-001','9-C999-008','8-C999-999']),'9-C999-009'));
test('invalid identifiers and overflow blocked',()=>{assert.throws(()=>nextCode('x','C999',[]));assert.throws(()=>nextCode('9','C999',['9-C999-999']));});
test('all measurements and confirmations required',()=>{assert.equal(validateDraft(draft).length,41);assert.throws(()=>validateDraft({...draft,tag:false}));assert.throws(()=>validateDraft({...draft,measurements:{length:41}}));});
test('continuous session keeps box and prevents duplicate codes',()=>{const s={box:'9',customer:'C999',items:[]};const a=saveMockItem(s,draft,['9-C999-005']);const b=saveMockItem(a,draft,['9-C999-005']);assert.equal(b.items[1].code,'9-C999-007');assert.equal(s.items.length,0);});
