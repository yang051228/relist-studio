import {createHash} from 'node:crypto';
import {assertSalesGenerationAllowed} from './sales-generation-guard.mjs';
// Offline orchestration only. No network, real credentials, or persistent writes.
export function createMockSalesExecutor({load,claim,generate,finish}){
 if(typeof window!=='undefined'||[load,claim,generate,finish].some(x=>typeof x!=='function'))throw Error('Invalid synthetic executor');
 return async ({ownerId,code})=>{
  if(ownerId!=='mock-owner'||!/^99-C999-[0-9]{3}$/.test(code))throw Error('Synthetic request required');
  const snapshot=await load({ownerId,code});
  const verify=(s)=>{
   if(s?.item?.code!==code)throw Error('Inventory mismatch');
   assertSalesGenerationAllowed({...s,ownerId});
   if(!Number.isSafeInteger(s.item.revision)||s.item.revision<1||!Number.isSafeInteger(s.selection.revision)||s.selection.revision<1||s.photos.some(p=>!(/^[0-9a-f]{64}$/).test(p.digest)))throw Error('Missing revision or photo digest');
   return createHash('sha256').update(JSON.stringify([ownerId,code,s.item.revision,s.selection.revision,s.photos.map(p=>[p.id,p.role,p.digest,p.size]),'kc-copy-v1'])).digest('hex');
  };
  const key=verify(snapshot);
  if(await claim({ownerId,code,key})!==true)return {status:'duplicate'};
  try{
   const current=await load({ownerId,code});
   if(verify(current)!==key)throw Error('Stale selection');
   const result=await generate(structuredClone(current));
   if(!result||typeof result.full_post_text!=='string'||!result.full_post_text.trim())throw Error('Invalid generated content');
   // finish must compare key/revisions atomically in the future durable adapter.
   const latest=await load({ownerId,code});
   if(verify(latest)!==key)throw Error('Stale selection');
   if(await finish({ownerId,code,key,status:'complete',result})!==true)throw Error('Completion rejected');
   return {status:'complete'};
  }catch{
   await finish({ownerId,code,key,status:'uncertain'});
   return {status:'uncertain'};
  }
 };
}
