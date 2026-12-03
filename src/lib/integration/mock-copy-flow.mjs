import {buildKidsclosetCopyPrompt} from './copy-prompt.mjs';
import {assertSalesGenerationAllowed} from './sales-generation-guard.mjs';
import {createMockSalesExecutor} from './mock-sales-executor.mjs';
// Synthetic adapter only: no Gemini SDK, credentials or network.
export function createMockCopyFlow({load,claim,finish,model}){
 if(typeof model!=='function')throw Error('Synthetic model required');
 return createMockSalesExecutor({load,claim,finish,generate:async snapshot=>{
  assertSalesGenerationAllowed(snapshot);
  const product=snapshot.product;
  if(!product||product.code!==snapshot.item.code||product.ownerId!==snapshot.ownerId)throw Error('Verified product required');
  const prompt=buildKidsclosetCopyPrompt(product,snapshot.profile);
  const photos=snapshot.photos.map((p,image_index)=>({image_index,role:p.role,digest:p.digest}));
  const result=await model({prompt,photos});
  if(!result||!Array.isArray(result.title_candidates)||result.title_candidates.length!==3||result.title_candidates.some(x=>typeof x!=='string'||!x.trim())||!Array.isArray(result.photo_captions)||result.photo_captions.length!==photos.length)throw Error('Invalid copy');
  for(const p of photos){
   const rows=result.photo_captions.filter(c=>c?.image_index===p.image_index);
   if(rows.length!==1||['headline','detail'].some(k=>typeof rows[0][k]!=='string'||!rows[0][k].trim()||Array.from(rows[0][k]).length>24||/[\r\n]/.test(rows[0][k]))||rows[0].headline.trim()===rows[0].detail.trim())throw Error('Invalid photo copy');
  }
  return result;
 }});
}
