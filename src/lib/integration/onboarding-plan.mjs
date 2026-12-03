// Read-only planning: no external writes and no reservation of codes.
import {nextCode,validateDraft} from './onboarding.mjs';
import {normalizeProductCode} from './safety.mjs';
export function planOnboarding({rows,photos,box,customer,draft,confirmedSize,brand='',description=''}){
 if(!Array.isArray(rows)||!Array.isArray(photos))throw Error('Inventory unavailable');
 const prefix=box+'-'+customer+'-';
 const occupied=new Set();
 for(const row of rows){
  const raw=String(row[0]??'').trim(),code=normalizeProductCode(raw);
  if(raw.startsWith(prefix)&&!code)throw Error('Existing code requires review');
  if(code)occupied.add(code);
 }
 for(const photo of photos){
  const code=normalizeProductCode(photo.name);
  if(code)occupied.add(code);
  else if(String(photo.name??'').startsWith(prefix))throw Error('Existing photo requires review');
 }
 const code=nextCode(box,customer,[...occupied]);
 const measurements=validateDraft(draft);
 if(typeof confirmedSize!=='string'||!/^(60|70|80|90|100|110|120|130|140|150|160)$/.test(confirmedSize))throw Error('Confirm a supported size');
 if(typeof brand!=='string'||brand.length>100||typeof description!=='string'||description.length>200)throw Error('Invalid description');
 const cells={A:code,E:draft.category,F:brand.trim(),G:draft.grade,Q:confirmedSize,R:description.trim(),S:draft.care,U:'완료'};
 const columns=draft.category==='하의'?['L','M','N','O']:['H','I','J','K'];
 Object.values(measurements).forEach((v,i)=>{cells[columns[i]]=v;});
 // Formula-owned cells B,V,X and operational status columns are intentionally excluded.
 return {code,cells,photoFilename:code+'.jpg',reserved:false,written:false};
}
