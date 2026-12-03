import {matchInventory, normalizeProductCode} from './safety.mjs';
export function inventoryView(rows,photos) {
 const codes=rows.map(r=>String(r[0]??'').trim());
 const canonical=codes.map(c=>normalizeProductCode(c));
 const matches=matchInventory(canonical.map((c,i)=>c??'INVALID-'+i),photos);
 const items=rows.map((r,i)=>({key:i,code:codes[i],category:String(r[4]??''),brand:String(r[5]??''),grade:String(r[6]??''),size:String(r[16]??''),measurements:r.slice(7,15),saleStatus:String(r[24]??''),status:canonical[i]?matches[i].status:'invalid'}));
 const known=new Set(canonical.filter(Boolean));
 const unmatched=photos.filter(p=>!known.has(normalizeProductCode(p.name))).map(p=>({name:p.name}));
 return {items,unmatched};
}
export function filterInventory(items,{query='',status='all',page=1,pageSize=24}={}) {
 const q=query.trim().toLowerCase();
 const found=items.filter(x=>(status==='all'||x.status===status)&&[x.code,x.category,x.brand,x.size].some(v=>v.toLowerCase().includes(q)));
 const size=Math.max(1,Math.min(48,Math.floor(pageSize)||24));
 const pages=Math.max(1,Math.ceil(found.length/size));
 const current=Math.max(1,Math.min(pages,Math.floor(page)||1));
 return {items:found.slice((current-1)*size,current*size),total:found.length,pages,page:current};
}
export function syntheticInventory() {
 const rows=Array.from({length:393},(_,i)=>{const r=Array(26).fill('');r[0]='99-C999-'+String(i+1).padStart(3,'0');r[4]=i%2?'하의':'상의';r[5]='테스트 브랜드';r[6]='우수';r[16]='110';return r;});
 const photos=rows.slice(0,392).map((r,i)=>({id:'fixture-'+i,name:r[0]+(i%7===0?'(판매완료)':'')+'.jpg'}));
 photos[0].name='99-C999-1.jpg';
 return {rows,photos};
}
