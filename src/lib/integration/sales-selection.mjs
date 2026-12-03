// Synthetic inventory only. No external writes or AI calls.
export function eligibleForSelection(item){
 return !!item && /^99-C999-[0-9]{3}$/.test(item.code) && item.status==='matched' && !['판매완료','판매 완료','판매중','판매 중','sold','selling','published'].includes(String(item.saleStatus??'').trim());
}
export function toggleSelection(items,selected,code){
 const item=items.find(x=>x.code===code);
 if(selected.includes(code))return selected.filter(x=>x!==code);
 if(!eligibleForSelection(item)||items.filter(x=>x.code===code).length!==1)throw Error('상품 상태를 먼저 확인하세요.');
 if(selected.length>=30)throw Error('한 번에 최대 30벌까지 선별할 수 있습니다.');
 return [...selected,code];
}
export function salesQueue(items,selected){
 return items.filter(x=>selected.includes(x.code)&&eligibleForSelection(x)&&items.filter(y=>y.code===x.code).length===1);
}
export function prepareSalesDraft(items,selected,code){
 const item=salesQueue(items,selected).find(x=>x.code===code);
 if(!item)throw Error('판매 대상으로 선별한 상품만 제작할 수 있습니다.');
 return {code:item.code,category:item.category,brand:item.brand,size:item.size,stage:'awaiting_sales_photos',aiCalls:0};
}

export const SALES_STORAGE_KEY='kc-demo-sales-v1';
export function recoverSelection(items,raw,now=Date.now()){
 try{
  if(typeof raw!=='string'||raw.length>4096)return [];
  const value=JSON.parse(raw);
  if(!value||value.version!==1||!Number.isFinite(value.expires)||value.expires<=now||value.expires>now+28800000||!Array.isArray(value.codes)||value.codes.length>30)return [];
  return salesQueue(items,[...new Set(value.codes.filter(x=>typeof x==='string'))]).map(x=>x.code);
 }catch{return [];}
}
export function encodeSelection(items,selected,now=Date.now()){
 return JSON.stringify({version:1,expires:now+28800000,codes:salesQueue(items,selected).map(x=>x.code).slice(0,30)});
}
export function validateSalesPhotos(photos){
 if(!Array.isArray(photos)||photos.length<1||photos.length>4)throw Error('판매용 사진은 1~4장 선택하세요.');
 if(photos.some(x=>!x||x.type!=='image/jpeg'||!Number.isInteger(x.size)||x.size<1||x.size>1048576))throw Error('압축한 JPEG 사진만 허용됩니다.');
 return true;
}
