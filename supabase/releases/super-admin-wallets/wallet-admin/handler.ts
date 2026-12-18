import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { allowedOrigins, headers, readInput, reply } from "../_shared/registration.ts";
import { createReviewSessions } from "./review-session.mjs";
import { readMemberSo } from "./member-so.mjs";
import { isReceiptInput,parseReceiptEndpoint,runSignedRewardReceipt } from "./referral-receipt-route.mjs";
import { createRewardLedgerRoute } from "../../referral-approval-queue/admin-ledger-route.mjs";

const address = /^0x[a-f0-9]{40}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export async function handleAdmin(req: Request): Promise<Response> {
  const origin = req.headers.get("Origin") ?? "";
  if (!allowedOrigins.has(origin)) return new Response(null, { status:403 });
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers:headers(origin)});
  const fail = (status: number) => reply({error:"Review request refused"},status,origin);
  if (req.method !== "POST") return fail(405);
  try {
    const endpoint = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY");
    if (!endpoint || !key) return fail(503);
    const body = await readInput(req);
    if (!body) return fail(400);
    const { admin, action, id, applicant, signature, session: sessionToken, start_session: startSession } = body;
    const secret = Deno.env.get("SIDUO_MEMBER_ADMIN_SESSION_SECRET") ?? Deno.env.get("MEMBER_SESSION_SECRET");
    const codec = sessionToken !== undefined || startSession === true ? await createReviewSessions(secret,origin,endpoint) : null;
    if (startSession !== undefined && startSession !== true) return fail(400);
    if (sessionToken !== undefined && (startSession !== undefined || signature !== undefined || body.nonce !== undefined || body.issued !== undefined)) return fail(400);
    if (startSession === true && !codec) return fail(503);
    const session = sessionToken === undefined ? null : await codec?.verify(sessionToken);
    if (sessionToken !== undefined && (!session || session.actor !== admin)) return fail(401);
    if (sessionToken === undefined && body.operation_nonce !== undefined) return fail(400);
    const nonce = session ? body.operation_nonce : body.nonce;
    const issued = session ? new Date().toISOString() : body.issued;
    if (typeof admin !== "string" || !address.test(admin) ||
        typeof action !== "string" || !["queue","admin_stats","admin_audit","admin_permissions","announcement_list","announcement_save","announcement_publish","announcement_archive","reward_receipt_verify","reward_ledger_read","member_directory","member_so_balance","approve","reject","invite_issue","invite_issue_3h","invite_list","invite_revoke"].includes(action) ||
        typeof nonce !== "string" || !/^[a-f0-9]{32}$/.test(nonce) ||
        typeof issued !== "string" || !Number.isFinite(Date.parse(issued)) ||
        new Date(issued).toISOString() !== issued || (!session && (typeof signature !== "string" ||
        !/^0x[a-fA-F0-9]{130}$/.test(signature)))) return fail(400);
    const isInvite = action === "invite_issue" || action === "invite_issue_3h";
    const isLedger = action === "invite_list" || action === "invite_revoke";
    const receiptAction=action==="reward_receipt_verify";
    const rewardLedgerAction=action==="reward_ledger_read";
    const rewardLedgerEnabled=Deno.env.get("SIDUO_REFERRAL_LEDGER_ENABLED")==="true";
    if(rewardLedgerAction){
      if(!session)return fail(401);
      if(!rewardLedgerEnabled)return fail(503);
      if(Object.keys(body).some(k=>!["admin","action","id","applicant","session","operation_nonce","reward_page"].includes(k)))return fail(400);
    }else if(body.reward_page!==undefined)return fail(400);
    const rewardReceipt=body.reward_receipt;
    if(receiptAction){
      if(!session)return fail(401);
      if(!isReceiptInput(rewardReceipt)||id!==null||applicant!==null||
         Object.keys(body).some(k=>!["admin","action","id","applicant","session","operation_nonce","reward_receipt"].includes(k)))return fail(400);
    }else if(rewardReceipt!==undefined)return fail(400);
    const receiptEndpoint=Deno.env.get("SIDUO_REFERRAL_RECEIPT_RPC_URL");
    const receiptEnabled=Deno.env.get("SIDUO_REFERRAL_RECEIPT_ENABLED")==="true"&&Boolean(parseReceiptEndpoint(receiptEndpoint));
    const announcementAction = action.startsWith("announcement_");
    if (action === "member_so_balance" && !session) return fail(401);
    if (announcementAction && action !== "announcement_list" && !session) return fail(401);
    const note = body.announcement as Record<string,unknown> | undefined;
    if (announcementAction) {
      if (action === "announcement_list") { if(note!==undefined) return fail(400); }
      else {
        if (!note || typeof note !== "object" || Array.isArray(note) || Object.keys(note).some(k=>!["id","revision","title","content"].includes(k))) return fail(400);
        if (note.id === null ? (action !== "announcement_save" || note.revision !== null) :
          (typeof note.id !== "string" || !uuid.test(note.id) || typeof note.revision !== "number" || !Number.isSafeInteger(note.revision) || note.revision < 1 || note.revision >= 2147483647)) return fail(400);
        if (action === "announcement_save" ? (typeof note.title !== "string" || typeof note.content !== "string" ||
          !note.title.trim() || !note.content.trim() || [...note.title].length > 120 || [...note.content].length > 4000 ||
          note.title.includes("\u0000") || note.content.includes("\u0000")) : (note.title!==undefined||note.content!==undefined)) return fail(400);
      }
    } else if (note!==undefined) return fail(400);
    if (receiptAction || rewardLedgerAction || announcementAction || ["admin_permissions","admin_stats","admin_audit"].includes(action) ? (id !== null || applicant !== null) :
        action === "member_so_balance" ? (id !== null || typeof applicant !== "string" || !address.test(applicant)) :
        action === "member_directory" ? (id !== null || (applicant !== null && (typeof applicant !== "string" || !address.test(applicant)))) :
        (action === "queue" || isInvite || action === "invite_list") ? (id !== null || applicant !== null) :
        action === "invite_revoke" ? (typeof id !== "string" || !uuid.test(id) || applicant !== null) :
        (typeof id !== "string" || !uuid.test(id) || typeof applicant !== "string" ||
          !address.test(applicant) || applicant === admin)) return fail(400);
    const age = Date.now()-Date.parse(issued);
    if (age >= 120000 || age < -15000) return fail(401);
    if (!session) {
    const message = [
      "SIDUO Member Review", "Site: "+origin, "Service: "+new URL(endpoint).origin,
      "Chain ID: 56", "Admin: "+admin, "Action: "+action,
      "Application: "+((isLedger ? null : id) ?? "-"), "Applicant: "+(applicant ?? "-"),
      ...(isLedger ? ["Invite ID: "+(id ?? "-")] : []),
      ...(isInvite ? [action === "invite_issue_3h" ? "Invite: one use, valid for 180 minutes" : "Invite: one use, valid for 60 minutes"] : []),
      ...(startSession === true ? ["Starts an SIDUO member-admin session for applications, member details and invites. Active use renews it; it expires after 30 minutes idle or 24 hours total."] : []),
      "Nonce: "+nonce, "Issued At: "+issued, "Valid for 120 seconds. No token transfers or approvals.",
    ].join("\n");
    try {
      const signer = await recoverMessageAddress({message,signature:signature as `0x${string}`});
      if (signer.toLowerCase() !== admin) return fail(401);
    } catch { return fail(401); }
    }
    async function success(result: unknown) {
      const renewed = await codec?.issue(admin,session?.startedAt);
      return reply({result,...(renewed?{session:renewed,reward_ledger:rewardLedgerEnabled}:{}),...(action==="member_directory"?{receipt_verification:receiptEnabled}:{})},200,origin);
    }
    const db = createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
    if(rewardLedgerAction){
      const list=createRewardLedgerRoute({enabled:"enabled",origin,verifyAdminSession:async()=>session?.actor,rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args)});
      const result=await list({requestOrigin:origin,session:sessionToken,body:body.reward_page??{}});
      if(result.status===400)return fail(400);
      if(result.status===401)return fail(401);
      if(result.status===403)return fail(403);
      if(result.status!==200)return fail(503);
      return success({rows:result.rows,next:result.next});
    }
    if(receiptAction){
      if(!receiptEnabled)return fail(503);
      try{
        return success(await runSignedRewardReceipt(rewardReceipt,{db,admin,operationNonce:nonce,endpoint:receiptEndpoint}));
      }catch(error){
        const message=error instanceof Error?error.message:"";
        return fail(message==="ADMIN_REQUIRED"?403:message==="REVIEW_EXPIRED"?401:message==="REVIEW_CONFLICT"?409:503);
      }
    }
    if(announcementAction){
      const {data,error}=await db.rpc("admin_member_announcements",{
        p_actor:admin,p_action:action.slice("announcement_".length),p_id:note?.id??null,p_revision:note?.revision??null,
        p_title:note?.title??null,p_content:note?.content??null,p_nonce:nonce,
      });
      if(error)return fail(error.message==="SUPER_ADMIN_REQUIRED"?403:error.message==="ANNOUNCEMENT_CONFLICT"?409:error.message==="ANNOUNCEMENT_INPUT"?400:503);
      return success(data);
    }
    if(action==="admin_stats"||action==="admin_audit"){
      const {data,error}=await db.rpc("admin_console_snapshot",{
        p_admin:admin,p_view:action==="admin_stats"?"stats":"audit",p_nonce:nonce,p_issued_at:issued,
      });
      if(error){const m=error.message;
        return fail(m==="ADMIN_REQUIRED"||m==="SUPER_ADMIN_REQUIRED"?403:m==="REVIEW_EXPIRED"?401:m==="REVIEW_CONFLICT"?409:503);
      }
      return success(data);
    }
    if(action==="admin_permissions"){
      const view=(p_action:"own_role"|"list_roles")=>db.rpc("super_admin_wallet_control",{
        p_actor:admin,p_action,p_target:null,p_nonce:nonce,p_issued_at:issued,
      });
      const current=await view("own_role");
      if(current.error)return fail(current.error.message==="ADMIN_REQUIRED"?403:503);
      const role=current.data?.role;
      if(role==="admin")return success({role});
      if(role!=="super_admin")return fail(403);
      const detail=await view("list_roles");
      if(detail.error){
        const m=detail.error.message;
        return fail(m==="ADMIN_REQUIRED"||m==="SUPER_ADMIN_REQUIRED"?403:m==="REVIEW_EXPIRED"?401:m==="REVIEW_CONFLICT"?409:503);
      }
      return success({role, wallets:detail.data?.wallets, history:detail.data?.history});
    }
    if (action === "member_directory" || action === "member_so_balance") {
      const {data,error} = await db.rpc("list_reviewed_members",{
        p_admin:admin,p_wallet:applicant,p_nonce:nonce,p_issued_at:issued,
      });
      if (error) {
        if (error.message === "ADMIN_REQUIRED") return fail(403);
        if (error.message === "REVIEW_CONFLICT") return fail(409);
        if (error.message === "REVIEW_EXPIRED") return fail(401);
        if (error.message === "INVALID_REVIEW") return fail(400);
        return fail(503);
      }
      if(action==="member_so_balance"){
        if(!Array.isArray(data)||!data.some(row=>row?.wallet_address===applicant))return fail(404);
        const raw=await readMemberSo(applicant);
        if(raw===null)return fail(503);
        return success({wallet:applicant,balanceRaw:raw,checkedAt:new Date().toISOString()});
      }
      return success(data);
    }
    if (isLedger) {
      const {data,error}=await db.rpc("manage_member_invites",{
        p_admin:admin,p_action:action,p_invite_id:id,p_nonce:nonce,p_issued_at:issued,
      });
      if (error) {
        if (error.message === "ADMIN_REQUIRED") return fail(403);
        if (error.message === "REVIEW_EXPIRED") return fail(401);
        if (error.message === "REVIEW_CONFLICT") return fail(409);
        return fail(503);
      }
      return success(data);
    }
    if (isInvite) {
      const toHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
      const code = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
      const {data,error} = await db.rpc(action === "invite_issue_3h" ? "issue_member_invite_3h" : "issue_member_invite", {
        p_admin:admin,p_nonce:nonce,p_issued_at:issued,p_code_hash:hash,
      });
      if (error) {
        if (error.message === "ADMIN_REQUIRED") return fail(403);
        if (error.message === "REVIEW_CONFLICT") return fail(409);
        if (error.message === "REVIEW_EXPIRED") return fail(401);
        if (error.message === "INVITE_RATE_LIMIT") return fail(429);
        return fail(503);
      }
      if (!data || typeof data.expiresAt !== "string") return fail(503);
      return success({code,expiresAt:data.expiresAt});
    }
    const {data,error} = await db.rpc("review_member_application", {
      p_admin:admin,p_action:action,p_registration_id:id,p_applicant:applicant,
      p_nonce:nonce,p_issued_at:issued,
    });
    if (error) {
      if (error.message === "ADMIN_REQUIRED") return fail(403);
      if (error.message === "REVIEW_CONFLICT") return fail(409);
      if (error.message === "REVIEW_EXPIRED") return fail(401);
      if (error.message === "INVALID_REVIEW") return fail(400);
      return fail(503);
    }
    return success(data);
  } catch { return fail(503); }
}

