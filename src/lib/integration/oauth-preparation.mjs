import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
// Offline preparation only: no callback route, no token exchange, no live consent.
export const SCOPES=Object.freeze(['https://www.googleapis.com/auth/spreadsheets.readonly','https://www.googleapis.com/auth/drive.metadata.readonly']);
export function prepareMockConsent({clientId,redirectUri,ownerId,now=Date.now()}){
 if(typeof window!=='undefined')throw Error('Server only');
 if(clientId!=='synthetic-client'||redirectUri!=='https://example.invalid/oauth/callback'||typeof ownerId!=='string'||!ownerId)throw Error('Synthetic configuration required');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url');
 const challenge=createHash('sha256').update(verifier).digest('base64url');
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:SCOPES.join(' '),access_type:'offline',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
 return {url:url.toString(),pending:{state,verifier,ownerId,expires:now+600000}};
}
export function validateMockCallback({pending,state,ownerId,now=Date.now()}){
 if(!pending||pending.ownerId!==ownerId||!Number.isFinite(pending.expires)||pending.expires<=now||pending.expires>now+600000||typeof state!=='string'||typeof pending.state!=='string')throw Error('Invalid or expired OAuth state');
 const a=Buffer.from(state),b=Buffer.from(pending.state);
 if(a.length!==b.length||!timingSafeEqual(a,b))throw Error('OAuth state mismatch');
 return true;
}
export function verifyGrantedScopes(granted){
 if(typeof granted!=='string')throw Error('Missing scopes');
 const set=new Set(granted.trim().split(/\s+/));
 if(set.size!==SCOPES.length||SCOPES.some(s=>!set.has(s)))throw Error('Unexpected granted scopes');
 return true;
}

 // In-memory synthetic state store. Production requires durable atomic consumption.
export function createMockConsentStore({now=Date.now}={}){
 const pending=new Map();
 return Object.freeze({
  begin(ownerId){
   if(ownerId!=='mock-owner')throw Error('Synthetic owner required');
   const t=now();
   for(const [key,value] of pending)if(value.expires<=t)pending.delete(key);
   if(pending.size>=10)throw Error('Too many pending requests');
   const result=prepareMockConsent({clientId:'synthetic-client',redirectUri:'https://example.invalid/oauth/callback',ownerId,now:t});
   pending.set(result.pending.state,result.pending);
   return {url:result.url};
  },
  consume({state,ownerId}){
   if(typeof state!=='string'||state.length!==43)throw Error('Invalid OAuth state');
   const record=pending.get(state);
   validateMockCallback({pending:record,state,ownerId,now:now()});
   pending.delete(state);
   return {verifier:record.verifier};
  }
 });
}
