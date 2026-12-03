import {createHash} from 'node:crypto';
import {prepareMockConsent,verifyGrantedScopes} from './oauth-preparation.mjs';
// Storage contract: adapter must implement atomic consume and encrypted persistence.
// Synthetic-only until a reviewed database adapter and consent route are activated.
export function createEncryptedMockConsent({cipher,store,now=Date.now}){
 if(typeof window!=='undefined'||!cipher||!store||['insert','consume','saveCredential'].some(k=>typeof store[k]!=='function'))throw Error('Invalid storage adapter');
 const hash=s=>createHash('sha256').update(s).digest('hex');
 const ownerCheck=o=>{if(o!=='mock-owner')throw Error('Synthetic owner required');};
 return Object.freeze({
  async begin(ownerId){
   ownerCheck(ownerId);
   const {url,pending}=prepareMockConsent({clientId:'synthetic-client',redirectUri:'https://example.invalid/oauth/callback',ownerId,now:now()});
   const record={stateHash:hash(pending.state),ownerId,expires:pending.expires,envelope:cipher.seal(pending.verifier,ownerId,'oauth-verifier')};
   if(await store.insert(record)!==true)throw Error('Consent storage unavailable');
   return {url};
  },
  async consume({ownerId,state}){
   ownerCheck(ownerId);
   if(typeof state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(state))throw Error('Invalid state');
   const stateHash=hash(state),t=now(),r=await store.consume({stateHash,ownerId,now:t});
   if(!r||r.stateHash!==stateHash||r.ownerId!==ownerId||!Number.isFinite(r.expires)||r.expires<=t||r.expires>t+600000)throw Error('Invalid or expired consent');
   return {verifier:cipher.open(r.envelope,ownerId,'oauth-verifier')};
  },
  async saveSyntheticCredential({ownerId,refreshToken,grantedScopes}){
   ownerCheck(ownerId);verifyGrantedScopes(grantedScopes);
   if(typeof refreshToken!=='string'||!refreshToken.startsWith('fixture-'))throw Error('Synthetic token required');
   const envelope=cipher.seal(refreshToken,ownerId,'refresh-token');
   if(await store.saveCredential({ownerId,envelope})!==true)throw Error('Credential storage unavailable');
   return {saved:true};
  }
 });
}
