import {randomUUID} from 'node:crypto';
const SUPABASE='https://zylbqpnrgrfkbqpakovw.supabase.co';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Server-only adapter. Disabled until the journal migration and writer are verified.
export function createRegistrationJournal({owner,env=process.env,fetcher=globalThis.fetch}={}){
 if(typeof window!=='undefined'||!uuid.test(owner??'')||env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='feat/kidscloset-safe-onboarding'||env.KC_ONBOARDING_JOURNAL_APPROVED!=='true'||env.NEXT_PUBLIC_SUPABASE_URL!==SUPABASE||!env.KC_SUPABASE_SECRET_KEY?.startsWith('sb_secret_'))throw Error('Journal disabled');
 return {async withExclusiveLease(reservation,run){
  if(!uuid.test(reservation?.requestId??'')||reservation.reserved!==true)throw Error('Invalid reservation');
  const token=randomUUID();
  async function rpc(action,plan){
   const response=await fetcher(SUPABASE+'/rest/v1/rpc/kc_registration_journal',{
    method:'POST',headers:{apikey:env.KC_SUPABASE_SECRET_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({p_owner:owner,p_request:reservation.requestId,p_token:token,p_action:action,p_photo:plan?.photoId??null,p_row:plan?.rowNumber??null}),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)
   });
   if(!response.ok)throw Error('Registration journal unavailable');
   const state=await response.json();
   if(!state||!['idle','photo_pending','sheet_pending','complete'].includes(state.state)||state.active!==(action!=='release'))throw Error('Invalid journal response');
   return state;
  }
  await rpc('acquire');
  const lease={
   assertActive:async()=>{await rpc('inspect');},
   getPendingIntent:async()=>{const s=await rpc('inspect');return s.state==='photo_pending'?'photo':s.state==='sheet_pending'?'sheet':null;},
   recordIntent:async(kind,plan)=>{if(!['photo','sheet'].includes(kind))throw Error('Invalid intent');await rpc('intent_'+kind,plan);},
   resolveIntent:async(kind,plan)=>{if(kind==='photo')await rpc('resolve_photo',plan);else if(kind==='sheet'&&plan.state==='complete')await rpc('complete',plan);else throw Error('Invalid resolution');},
   markComplete:async plan=>{if(plan.state!=='complete')throw Error('Missing completion evidence');await rpc('complete',plan);}
  };
  // Release only our own lease. Pending intents survive and block other registrations.
  // A process crash or failed release leaves the global lock closed until reconciliation.
  try{return await run(lease);}finally{await rpc('release');}
 }};
}
