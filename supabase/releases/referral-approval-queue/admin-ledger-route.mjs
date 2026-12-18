// Inactive standalone route candidate. Wire only with the current verified administrator session codec and service-side RPC. Read-only reward queue access; no transfer, prepared reward creation, or signing.
export function createRewardLedgerRoute({enabled, origin, verifyAdminSession, rpc}) {
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const instant=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
 return async function handle({requestOrigin,session,body}={}) {
  if (enabled!=="enabled"||!origin||requestOrigin!==origin)return {status:403};
  if (typeof session!=="string"||session.length===0||session.length>4096)return {status:401};
  if (!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["limit","before","beforeId"].includes(k)))return {status:400};
  const limit=body.limit??20,before=body.before??null,beforeId=body.beforeId??null;
  if (!Number.isInteger(limit)||limit<1||limit>50||(before===null)!==(beforeId===null)||
      (before!==null&&(!instant.test(before)||typeof before!=="string"||!Number.isFinite(Date.parse(before))||typeof beforeId!=="string"||!uuid.test(beforeId))))return {status:400};
  let actor;
  try {actor=await verifyAdminSession(session);}catch{return {status:401};}
  if (typeof actor!=="string"||!/^0x[a-f0-9]{40}$/i.test(actor))return {status:401};
  try {
   const {data,error}=await rpc("admin_referral_award_page",{p_admin:actor.toLowerCase(),p_limit:limit,p_before:before,p_before_id:beforeId});
   if(error?.message==="ADMIN_REQUIRED")return {status:403};
   if(error||!Array.isArray(data)||data.length>limit)return {status:503};
   const fields=["invitee_id","queued_at","recipient_wallet","state","amount_raw","tx_hash"];
   const rows=data.map(row=>Object.fromEntries(fields.map(k=>[k,row[k]??null])));
   const last=rows.length===limit?rows.at(-1):null;
   return {status:200,rows,next:last?{before:last.queued_at,beforeId:last.invitee_id}:null};
  } catch{return {status:503};}
 };
}
