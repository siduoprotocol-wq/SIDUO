// Candidate only. Do not bind to a public endpoint until the verifier checks the exact signed payload, origin and active session and the role-control DB operation enforces current roles, replay protection and audit atomically. It is not a second source of admin authority.
export function createRoleChangeCandidate({enabled,verifyFreshIntent,applyRoleChange,now=Date.now}) {
 const allowed=new Set(["enable_admin","disable_admin"]);
 const addr=x=>typeof x==="string"&&/^0x[0-9a-f]{40}$/i.test(x)&&!/^0x0{40}$/i.test(x);
 const lower=x=>x.toLowerCase();
 if(enabled!=="enabled")return async()=>({state:"disabled"});
 if(typeof verifyFreshIntent!=="function"||typeof applyRoleChange!=="function")throw new TypeError("missing role controls");
 return async ({command,target,signedIntent}={})=>{
  if(!allowed.has(command)||!addr(target)||!signedIntent)return {state:"invalid"};
  target=lower(target);
  let verified;
  try {verified=await verifyFreshIntent(signedIntent);} catch{return {state:"denied"};}
  const ms=now(), issuedAt=verified?.issuedAt;
  if(verified?.purpose!=="siduo.admin.role-change.v1"||verified.action!==command||!addr(verified.target)||lower(verified.target)!==target||!addr(verified.actor)||lower(verified.actor)===target||typeof verified.nonce!=="string"||!/^[a-f0-9]{32}$/.test(verified.nonce)||!Number.isSafeInteger(issuedAt)||issuedAt>ms||ms-issuedAt>=120000)return {state:"denied"};
  const outcome=await applyRoleChange({actor:lower(verified.actor),action:command,target,nonce:verified.nonce,issuedAt:new Date(issuedAt).toISOString()});
  return outcome?.role==="admin"&&outcome?.wallet===target&&outcome.active===(command==="enable_admin")?{state:"saved",wallet:target,active:outcome.active}:{state:"denied"};
 };
}
