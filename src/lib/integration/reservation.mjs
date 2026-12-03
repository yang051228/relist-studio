import {nextCode,validateDraft} from './onboarding.mjs';
// Test adapter only. Atomicity is confined to this instance, never a distributed guarantee.
export function createMockReservationStore(existing=[]){
 const used=new Set(existing), requests=new Map();
 return Object.freeze({reserve({box,customer,requestId}){
  if(box!=='99'||customer!=='C999'||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))throw Error('Invalid demo reservation');
  if(requests.has(requestId))return structuredClone(requests.get(requestId));
  if(requests.size>=997)throw Error('Demo limit reached');
  const code=nextCode(box,customer,[...used]);used.add(code);
  const entry={code,status:'reserved'};requests.set(requestId,entry);return structuredClone(entry);
 },commit({requestId,draft}){
  const entry=requests.get(requestId);if(!entry)throw Error('Reservation missing');
  const measurements=validateDraft(draft);
  const payload={category:draft.category,grade:draft.grade,care:draft.care,measurements,tag:true,photo:true};
  if(entry.status==='committed'){if(JSON.stringify(entry.payload)!==JSON.stringify(payload))throw Error('Idempotency conflict');return structuredClone(entry);}
  const next={...entry,status:'committed',payload};requests.set(requestId,next);return structuredClone(next);
 }});
}
