const SITE="https://reward-payout-qa.siduo-staging.pages.dev";
const DB="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const roles=new Set(["admin","member"]);
const address=/^0x[0-9a-f]{40}$/;
const opaque=/^[a-f0-9]{64}$/;
const signature=/^0x[0-9a-fA-F]{130}$/;
const scope=role=>"reward-preview-"+role;
const toHex=x=>Array.from(x,b=>b.toString(16).padStart(2,"0")).join("");
const fresh=()=>toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>toHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const fail=status=>({status});
const is=(regex,value)=>typeof value==="string"&&regex.test(value);
const wallet=x=>is(address,x)&&x!=="0x"+"0".repeat(40);
// store.issue replaces an older unconsumed challenge for exactly this actor and role.
// store.activate atomically consumes the challenge and inserts the hashed session key.
// recoverMessageAddress must be the established viem verifier, never browser data.
export function rewardPreviewAuth({endpoint,origin,enabled,adminWallet,memberWallet,store,recoverMessageAddress,now=Date.now}){
 const usable=()=>origin===SITE&&endpoint===DB&&enabled==="enabled"&&wallet(adminWallet)&&wallet(memberWallet)&&adminWallet!==memberWallet;
 const actorFor=role=>role==="admin"?adminWallet:memberWallet;
 const statement=(c)=>[
   "SIDUO reward preview login (test only)","Origin: "+SITE,
   "Wallet: "+c.actor,"Role: "+c.role,"Chain ID: 97","Nonce: "+c.nonce,
   "Expires: "+new Date(c.expiresAt).toISOString(),"Login only. No token transfer or approval."
 ].join("\n");
 return {
  async challenge(input){
   if(!usable())return fail(403);
   if(!input||Object.keys(input).length!==2||!roles.has(input.role)||input.actor!==actorFor(input.role))return fail(400);
   const c={actor:input.actor,role:input.role,nonce:fresh(),expiresAt:now()+120000};
   try{await store.issue(c);return {status:200,nonce:c.nonce,message:statement(c)};}catch{return fail(503);}
  },
  async login(input){
   if(!usable())return fail(403);
   if(!input||Object.keys(input).length!==4||!roles.has(input.role)||input.actor!==actorFor(input.role)||
      !is(opaque,input.nonce)||!is(signature,input.signature))return fail(400);
   const {actor,role,nonce}=input;
   try{
    const c=await store.load({actor,role,nonce});
    if(!c||c.actor!==actor||c.role!==role||c.nonce!==nonce||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=now())return fail(401);
    let signer;
    try { signer=await recoverMessageAddress({message:statement(c),signature:input.signature}); }
    catch { return fail(401); }
    if(typeof signer!=="string"||signer.toLowerCase()!==actor)return fail(401);
    const token=fresh(), tokenDigest=await digest(token);
    const ok=await store.activate({actor,role,nonce,tokenDigest,ttlSeconds:600});
    return ok===true?{status:200,token}:fail(401);
   }catch{return fail(503);}
  },
  async validateSession(token,context){
   if(!usable()||!is(opaque,token)||context?.origin!==SITE||context?.endpoint!==DB)return null;
   const row=await store.session(await digest(token));
   if(!row||!roles.has(row.role)||row.actor!==actorFor(row.role)||
      scope(row.role)!==context.scope||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=now())return null;
   return {origin:SITE,endpoint:DB,scope:context.scope,actor:row.actor};
  }
 };
}
