import {createPreviewReader,KC_BRANCH} from './preview-reader.mjs';
import {inventoryView} from './inventory.mjs';
export function isInventoryUserAllowed(user,env=process.env){
 if(!user||typeof user.id!=='string'||user.is_anonymous===true)return false;
 const ids=(env.KC_INVENTORY_ALLOWED_USER_IDS||'').split(',').map(x=>x.trim()).filter(x=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x));
 return ids.includes(user.id);
}
// Only an authenticated, explicitly authorized server caller can use this reader.
export function createInventoryEndpoint({env=process.env,authenticate,createReader=createPreviewReader}={}){
 let reader;
 return async function read({getOidcToken}={}){
  if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==KC_BRANCH||env.KC_INTEGRATION_MODE!=='READ_ONLY'||env.KC_GOOGLE_READ_APPROVED!=='true')return {status:404,body:{error:'Unavailable'}};
  const user=await authenticate();
  if(!user)return {status:401,body:{error:'Authentication required'}};
  if(!isInventoryUserAllowed(user,env))return {status:403,body:{error:'Access denied'}};
  try{
   // Use a request-specific identity provider; do not retain a request header across requests.
   reader=createReader({env,getOidcToken});
   const {rows,photos}=await reader.readSnapshot();
   const {items,unmatched}=inventoryView(rows,photos);
   return {status:200,body:{items,summary:{total:items.length,photos:photos.length,matched:items.filter(i=>i.status==='matched').length,unmatched:unmatched.length}}};
  }catch{return {status:503,body:{error:'Inventory unavailable'}};}
 };
}
