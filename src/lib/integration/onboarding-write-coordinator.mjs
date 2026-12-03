import {buildWritePlan} from './onboarding-write-plan.mjs';
// The writer must provide a durable, globally serialized operation lease.
// No actual Google adapter is enabled by this module.
export async function executeOnboardingWrite({reservation,photoBytes,writer,journal}){
 if(!reservation?.requestId||!reservation.photoSha256||!Buffer.isBuffer(photoBytes)||!photoBytes.length||photoBytes.length>1048576)throw Error('Missing registration identity');
 const {createHash}=await import('node:crypto');
 if(createHash('sha256').update(photoBytes).digest('hex')!==reservation.photoSha256)throw Error('Photo hash mismatch');
 return journal.withExclusiveLease(reservation,async lease=>{
  const snapshot=async()=>{await lease.assertActive();return buildWritePlan({reservation,...await writer.readSnapshot()});};
  let plan=await snapshot();
  if(plan.state==='complete'){await lease.markComplete(plan);return plan;}
  // Never retry an ambiguous external write blindly. Durable journal records
  // intent before each write. The next attempt must reconcile it first.
  const prior=await lease.getPendingIntent();
  if(prior){
   if(prior==='photo'&&plan.state==='sheet_pending')await lease.resolveIntent('photo',plan);
   else throw Error('Uncertain external write; reconciliation required');
  }
  if(plan.state==='photo_pending'){
   await lease.recordIntent('photo',plan);
   await lease.assertActive();
   await writer.createPhotoOnce({reservation,photoBytes});
   plan=await snapshot();
   if(plan.state!=='sheet_pending'&&plan.state!=='complete')throw Error('Photo write not verified');
   await lease.resolveIntent('photo',plan);
  }
  if(plan.state==='complete'){await lease.markComplete(plan);return plan;}
  // Re-read before selecting a blank row. All writers must share the lease;
  // manual sheet edits remain a race and must be excluded operationally.
  plan=await snapshot();
  if(plan.state==='complete'){await lease.markComplete(plan);return plan;}
  if(plan.state!=='sheet_pending')throw Error('Registration state changed');
  await lease.recordIntent('sheet',plan);
  await lease.assertActive();
  await writer.writeVerifiedBlankRow(plan);
  plan=await snapshot();
  if(plan.state!=='complete')throw Error('Sheet write not verified');
  await lease.resolveIntent('sheet',plan);
  await lease.markComplete(plan);
  return plan;
 });
}
