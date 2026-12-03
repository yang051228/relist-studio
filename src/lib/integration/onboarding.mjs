// Offline only. No database, network, credentials, or production writes.
export const measurementKeys = Object.freeze({상의:['length','shoulder','chest','sleeve'],외투:['length','shoulder','chest','sleeve'],원피스:['length','shoulder','chest','sleeve'],하의:['length','waist','rise','thigh']});
export function nextCode(box,customer,existing){
 if(!/^(0|[1-9]\d{0,5})$/.test(box)||!/^C\d{3}$/.test(customer))throw Error('박스번호와 고객번호를 확인하세요.');
 const prefix=box+'-'+customer+'-';
 let max=0;
 for(const code of existing){if(typeof code==='string'&&code.startsWith(prefix)){const tail=code.slice(prefix.length);if(!/^\d{1,3}$/.test(tail))throw Error('기존 번호 검수 필요');max=Math.max(max,Number(tail));}}
 if(max>=999)throw Error('일련번호 한도 초과');
 return prefix+String(max+1).padStart(3,'0');
}
export function validateDraft(d){
 const keys=d&&typeof d.category==='string'&&Object.hasOwn(measurementKeys,d.category)?measurementKeys[d.category]:null;
 if(!keys||!['S등급','우수','일반'].includes(d.grade)||!['필요','불필요'].includes(d.care)||d.tag!==true||d.photo!==true)throw Error('사진, 등급, 케어, 태그를 확인하세요.');
 if(!keys.every(k=>(['number','string'].includes(typeof d.measurements?.[k]))&&String(d.measurements[k]).trim()!==''&&Number.isFinite(Number(d.measurements[k]))&&Number(d.measurements[k])>0&&Number(d.measurements[k])<=200))throw Error('실측값을 확인하세요.');
 return Object.fromEntries(keys.map(k=>[k,Number(d.measurements[k])]));
}
export function saveMockItem(session, draft, existing=[]){
 const measurements=validateDraft(draft);
 const code=nextCode(session.box,session.customer,[...existing,...session.items.map(x=>x.code)]);
 return {...session,items:[...session.items,{code,category:draft.category,grade:draft.grade,care:draft.care,tag:true,photo:true,measurements}]};
}
