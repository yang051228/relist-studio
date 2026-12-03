// Server-side contract for the new inventory workflow. Not an authorization endpoint.
// The caller must load the selection and photos from trusted server storage, not request JSON.
export function assertSalesGenerationAllowed({item,selection,photos,ownerId}){
 if(typeof window!=='undefined')throw Error('Server only');
 if(!ownerId||!item||item.ownerId!==ownerId||!selection||selection.ownerId!==ownerId||selection.productCode!==item.code||selection.active!==true)throw Error('Verified sales selection required');
 if(item.status!=='matched'||!['available','ready'].includes(item.saleStatus))throw Error('Inventory unavailable');
 if(!Array.isArray(photos)||photos.length<1||photos.length>4)throw Error('Sales photos required');
 const ids=new Set();
 for(const p of photos){
  if(!p||p.ownerId!==ownerId||p.productCode!==item.code||p.purpose!=='sales'||!['full','detail'].includes(p.role)||p.mimeType!=='image/jpeg'||!Number.isInteger(p.size)||p.size<1||p.size>1048576||typeof p.id!=='string'||!p.id||ids.has(p.id))throw Error('Invalid sales photo');
  ids.add(p.id);
 }
 if(!photos.some(p=>p.role==='full'))throw Error('Full sales photo required');
 return true;
}
