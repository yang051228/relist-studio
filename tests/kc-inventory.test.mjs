import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryView,filterInventory,syntheticInventory} from '../src/lib/integration/inventory.mjs';
import {createGoogleReader} from '../src/lib/integration/reader.mjs';
test('393 synthetic products, 392 matches',()=>{const {rows,photos}=syntheticInventory();const v=inventoryView(rows,photos);assert.equal(v.items.length,393);assert.equal(v.items.filter(x=>x.status==='matched').length,392);assert.equal(v.items.filter(x=>x.status==='missing').length,1);});
test('normalized duplicate and orphan',()=>{const v=inventoryView([['99-C999-001'],['99-C999-1']],[{id:'a',name:'99-C999-001'},{id:'b',name:'99-C999-002'}]);assert.ok(v.items.every(x=>x.status==='ambiguous'));assert.equal(v.unmatched.length,1);});
test('search and pagination',()=>{const {rows,photos}=syntheticInventory();const v=inventoryView(rows,photos);assert.equal(filterInventory(v.items).items.length,24);assert.equal(filterInventory(v.items,{status:'missing'}).total,1);assert.equal(filterInventory(v.items,{query:'99-C999-001'}).total,1);});
test('live transport blocked even with approval',()=>assert.throws(()=>createGoogleReader({env:{KC_INTEGRATION_MODE:'READ_ONLY',KC_GOOGLE_READ_APPROVED:'true'}}),/Live transport disabled/));
