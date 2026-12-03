// Pure planning only. No network, credentials or external mutations.
const allowed=new Set(['A','E','F','G','H','I','J','K','L','M','N','O','Q','R','S','U']);
const validCode=/^(0|[1-9]\d{0,5})-C\d{3}-\d{3}$/;
const empty=v=>v===null||v===undefined||v==='';
export function buildWritePlan({reservation,rows,photos}){
 if(reservation?.reserved!==true||reservation.written!==false||!validCode.test(reservation.code)||reservation.cells?.A!==reservation.code||reservation.photoFilename!==reservation.code+'.jpg')throw Error('Confirmed reservation required');
 const entries=Object.entries(reservation.cells);
 if(entries.some(([k,v])=>!allowed.has(k)||!['string','number'].includes(typeof v)||(typeof v==='number'&&!Number.isFinite(v))))throw Error('Invalid cell mapping');
 for(const k of ['A','E','G','Q','S','U'])if(empty(reservation.cells[k]))throw Error('Missing required cell');
 // Rows must represent the full A:Z sheet range starting at row 6, including blanks.
 if(!Array.isArray(rows)||!Array.isArray(photos)||rows.length>1012||rows.some(r=>!Array.isArray(r)||r.length>26))throw Error('Invalid inventory snapshot');
 const code=reservation.code;
 const escaped=code.replace(/-/g,'\\-');
 const variant=new RegExp('^'+escaped+'(?:\\s|\\(|\\.|$)','i');
 const rowMatches=rows.map((r,i)=>({r,i})).filter(({r})=>String(r[0]??'').trim()===code);
 const photoMatches=photos.filter(p=>typeof p?.name==='string'&&variant.test(p.name));
 if(rowMatches.length>1||photoMatches.length>1)throw Error('Duplicate registration; manual reconciliation required');
 // Never assume a same-name existing file belongs to this request.
 const photo=photoMatches[0];
 if(photo&&(photo.name!==reservation.photoFilename||photo.requestId!==reservation.requestId||typeof reservation.requestId!=='string'||!photo.id||photo.sha256!==reservation.photoSha256||!/^[a-f0-9]{64}$/.test(reservation.photoSha256??'')))throw Error('Photo ownership or hash mismatch');
 if(rowMatches.length){
  const {r,i}=rowMatches[0];
  if(!photo||entries.some(([k,v])=>String(r[k.charCodeAt(0)-65]??'')!==String(v)))throw Error('Existing row mismatch; manual reconciliation required');
  return {state:'complete',code,rowNumber:i+6,photoId:photo.id,updates:[]};
 }
 // Only use truly unused rows. Formula columns B,V,X must be preserved by the writer.
 // Never overwrite values in any non-formula column, including remarks/status.
 const i=rows.findIndex(r=>Array.from({length:26},(_,j)=>j).every(j=>[1,21,23].includes(j)||empty(r[j])));
 if(i<0)throw Error('No verified empty row; manual intervention required');
 const rowNumber=i+6;
 return {state:photo?'sheet_pending':'photo_pending',code,rowNumber,photoId:photo?.id??null,updates:entries.map(([column,value])=>({range:"'2. 온보딩'!"+column+rowNumber,values:[[value]]})),valueInputOption:'RAW'};
}
