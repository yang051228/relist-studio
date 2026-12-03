// Adapter for isolated tests only. No live DB client or credentials.
export function createSharedSafety({mode='MOCK',execute}={}){
 if(mode!=='MOCK'||typeof execute!=='function')throw Error('Live shared safety disabled');
 const run=async (operation,args)=>{
  if(typeof window!=='undefined')throw Error('Server only');
  return execute(operation,args);
 };
 return Object.freeze({
  async acquireBudget(){
   const allowed=await run('acquire_quota',{});
   if(allowed!==true)throw Error('Shared request budget exhausted or unavailable');
  },
  async reserve({box,customer,requestId}){
   if(box!==99||customer!=='C999'||typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))throw Error('Invalid synthetic reservation');
   const code=await run('reserve',{box,customer,requestId});
   if(typeof code!=='string'||!/^99-C999-[0-9]{3}$/.test(code)||Number(code.slice(-3))<3)throw Error('Invalid reservation response');
   return code;
  }
 });
}
