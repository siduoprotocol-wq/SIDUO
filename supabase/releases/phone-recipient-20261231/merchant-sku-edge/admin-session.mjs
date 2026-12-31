const encoder=new TextEncoder();
const idle=30*60*1000, ceiling=24*60*60*1000;
const wallet=/^0x[a-f0-9]{40}$/;
const encode=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
export async function createAdminSessions(secret,origin,endpoint,now=Date.now,scope="admin"){
 if(!["admin","member"].includes(scope))return null;
 if(typeof secret!=="string"||encoder.encode(secret).length<32)return null;
 // Derive a domain-specific signing key rather than reusing another feature's token format.
 const master=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const scoped=await crypto.subtle.sign("HMAC",master,encoder.encode(JSON.stringify(["siduo-shop-"+scope+"-v2",origin,endpoint])));
 const key=await crypto.subtle.importKey("raw",scoped,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
 return {
  async issue(actor,startedAt=now()){
   if(!wallet.test(actor))throw Error("INVALID_ACTOR");
   const ts=now(), expiresAt=Math.min(ts+idle,startedAt+ceiling), id=crypto.randomUUID().replaceAll("-","");
   if(!Number.isSafeInteger(startedAt)||startedAt>ts||expiresAt<=ts)return null;
   const payload=[actor,startedAt,expiresAt,id].join(".");
   const mac=await crypto.subtle.sign("HMAC",key,encoder.encode(payload));
   return {token:payload+"."+encode(mac),expiresAt};
  },
  async verify(token){
   if(typeof token!=="string"||token.length>180)return null;
   const match=token.match(/^(0x[a-f0-9]{40})\.([0-9]{13})\.([0-9]{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
   if(!match)return null;
   const [,actor,start,until,id,sum]=match, startedAt=Number(start), expiresAt=Number(until);
   const t=now();
   if(startedAt>t||expiresAt<=t||expiresAt>t+idle||expiresAt>startedAt+ceiling)return null;
   const mac=Uint8Array.from(sum.match(/../g),x=>parseInt(x,16));
   if(!await crypto.subtle.verify("HMAC",key,mac,encoder.encode([actor,start,until,id].join("."))))return null;
   return expiresAt>now()?{actor,startedAt,expiresAt}:null;
  }
 };
}

