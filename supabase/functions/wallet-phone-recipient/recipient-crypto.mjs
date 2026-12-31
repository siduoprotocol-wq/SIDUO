const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const un64=s=>{if(typeof s!=='string'||! /^[A-Za-z0-9_-]+$/.test(s))throw Error('bad encoding');return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))};
export function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'}
export async function createRecipientCrypto(masterHex,project){
 if(!/^[a-f0-9]{64}$/.test(masterHex??'')||!project)throw Error('KEY_REQUIRED');
 const raw=Uint8Array.from(masterHex.match(/../g),x=>parseInt(x,16));
 const hkdf=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);raw.fill(0);
 const salt=enc.encode('siduo-order-recipient-v1:'+project);
 const key=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:enc.encode('encrypt')},hkdf,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const mac=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:enc.encode('fingerprint')},hkdf,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
 const additionalData=(purpose,aad)=>enc.encode(canonical([project,'siduo-recipient-v1',purpose,aad]));
 return {
  async seal(purpose,aad,value,dedup=value){
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:additionalData(purpose,aad),tagLength:128},key,enc.encode(canonical(value)));
   const fingerprint=hex(await crypto.subtle.sign('HMAC',mac,enc.encode(canonical([purpose,dedup]))));
   return {iv:b64(iv),ciphertext:b64(cipher),fingerprint};
  },
  async open(purpose,aad,iv,ciphertext){const nonce=un64(iv),ct=un64(ciphertext);if(nonce.length!==12||ct.length<17||ct.length>5000)throw Error('ciphertext');return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce,additionalData:additionalData(purpose,aad),tagLength:128},key,ct)))}
 };
}
