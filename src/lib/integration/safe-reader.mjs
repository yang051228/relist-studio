import {createGoogleReader} from './reader.mjs';
import {createSharedSafety} from './shared-safety.mjs';
// Test composition only; no external transport or live database is enabled.
export function createSafeMockReader({env,transport,execute}={}){
 if(typeof transport!=='function'||transport===globalThis.fetch)throw Error('Synthetic transport required');
 const safety=createSharedSafety({mode:'MOCK',execute});
 const reader=createGoogleReader({env,transport,budget:safety.acquireBudget});
 return Object.freeze({readSnapshot:reader.readSnapshot,reserve:safety.reserve});
}
