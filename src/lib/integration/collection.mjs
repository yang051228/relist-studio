// Project only collection/customer identifiers; never names or contact data.
export function parseCollectionPairs(values){
 if(!Array.isArray(values)||!Array.isArray(values[0])||String(values[0][0]).trim()!=='수거 번호'||String(values[0][1]).trim()!=='고객 번호')throw Error('Collection schema changed');
 const pairs=new Map();
 for(const row of values.slice(1)){
  if(!Array.isArray(row))throw Error('Invalid collection row');
  const box=String(row[0]??'').trim(),customer=String(row[1]??'').trim();
  if(!box&&!customer)continue;
  if(!/^(0|[1-9]\d{0,5})$/.test(box)||!/^C\d{3}$/.test(customer)||pairs.has(box))throw Error('Collection requires review');
  pairs.set(box,customer);
 }
 return [...pairs].map(([box,customer])=>({box,customer}));
}
export function assertCollectionPair(pairs,box,customer){
 if(!Array.isArray(pairs)||pairs.filter(p=>p.box===box).length!==1||!pairs.some(p=>p.box===box&&p.customer===customer))throw Error('Collection/customer mismatch');
}
