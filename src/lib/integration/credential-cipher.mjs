import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
// Server-only encryption primitive. Key provisioning and durable storage are separate approval gates.
export function createCredentialCipher({key,keyId}){
 if(typeof window!=='undefined')throw Error('Server only');
 if(!Buffer.isBuffer(key)||key.length!==32||typeof keyId!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(keyId))throw Error('Invalid encryption configuration');
 const secret=Buffer.from(key);
 const aad=(owner,purpose)=>{
  if(typeof owner!=='string'||!owner||owner.length>128||!['oauth-verifier','refresh-token'].includes(purpose))throw Error('Invalid credential context');
  return Buffer.from(JSON.stringify(['kc-v1',keyId,owner,purpose]));
 };
 const decode=(s,max)=>{
  if(typeof s!=='string'||s.length>max||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid credential envelope');
  const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw Error('Invalid credential envelope');return b;
 };
 return Object.freeze({
  seal(value,owner,purpose){
   if(typeof value!=='string'||!value||Buffer.byteLength(value)>8192)throw Error('Invalid credential');
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,iv);
   cipher.setAAD(aad(owner,purpose));
   const body=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
   return {version:1,keyId,iv:iv.toString('base64url'),body:body.toString('base64url'),tag:cipher.getAuthTag().toString('base64url')};
  },
  open(record,owner,purpose){
   try{
    if(!record||record.version!==1||record.keyId!==keyId)throw Error();
    const iv=decode(record.iv,16),tag=decode(record.tag,22),body=decode(record.body,10923);
    if(iv.length!==12||tag.length!==16||body.length>8192)throw Error();
    const decipher=createDecipheriv('aes-256-gcm',secret,iv);decipher.setAAD(aad(owner,purpose));decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body),decipher.final()]).toString('utf8');
   }catch{throw Error('Credential decryption denied');}
  }
 });
}
