const encoder=new TextEncoder();
const ttl=10*60*1000;
const wallet=/^0x[a-f0-9]{40}$/;
const encode=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
export async function createAdminSessions(secret,origin,endpoint,now=Date.now){
 if(typeof secret!=="string"||encoder.encode(secret).length<32)return null;
 // Derive a domain-specific signing key rather than reusing another feature's token format.
 const master=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const scoped=await crypto.subtle.sign("HMAC",master,encoder.encode(JSON.stringify(["siduo-shop-admin-v1",origin,endpoint])));
 const key=await crypto.subtle.importKey("raw",scoped,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
 return {
  async issue(actor){
   if(!wallet.test(actor))throw Error("INVALID_ACTOR");
   const expiresAt=now()+ttl, id=crypto.randomUUID().replaceAll("-","");
   const payload=[actor,expiresAt,id].join(".");
   const mac=await crypto.subtle.sign("HMAC",key,encoder.encode(payload));
   return {token:payload+"."+encode(mac),expiresAt};
  },
  async verify(token){
   if(typeof token!=="string"||token.length>180)return null;
   const match=token.match(/^(0x[a-f0-9]{40})\.([0-9]{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
   if(!match)return null;
   const [,actor,until,id,sum]=match, expiresAt=Number(until);
   const t=now();
   if(expiresAt<=t||expiresAt>t+ttl)return null;
   const mac=Uint8Array.from(sum.match(/../g),x=>parseInt(x,16));
   if(!await crypto.subtle.verify("HMAC",key,mac,encoder.encode([actor,until,id].join("."))))return null;
   return expiresAt>now()?actor:null;
  }
 };
}
