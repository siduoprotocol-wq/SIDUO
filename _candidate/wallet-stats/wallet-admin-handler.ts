import {exchangeInput,exchangeError} from "./exchange-http.mjs";
import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { allowedOrigins, headers, readInput, reply } from "../_shared/registration.ts";
import { createReviewSessions } from "./review-session.mjs";
import { readMemberSo } from "./member-so.mjs";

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
    const manual=action==="manual_reward_notice" || action==="manual_reward_status";
    if(manual){
      if(origin!=="https://siduoprotocol.com" || endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co")return fail(403);
      if(!session)return fail(401);
      if(Object.keys(body).some(k=>!["admin","action","id","applicant","session","operation_nonce","recipient"].includes(k)) ||
          typeof body.recipient!=="string" || !address.test(body.recipient))return fail(400);
    }else if(body.recipient!==undefined)return fail(400);
    if(action==="daily_reference_price") {
      if(origin!=="https://siduoprotocol.com" || endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co") return fail(403);
      if(!session) return fail(401);
      const reading=body.op==="read";
      if((!reading && body.op!=="publish") ||
         Object.keys(body).some(k=>!(reading?["action","admin","session","operation_nonce","op"]:["action","admin","session","operation_nonce","op","price","expectedVersion"]).includes(k)) ||
         typeof body.operation_nonce!=="string" || !/^[a-f0-9]{32}$/.test(body.operation_nonce) ||
         (!reading && (typeof body.expectedVersion!=="string" || !/^(0|[1-9][0-9]{0,18})$/.test(body.expectedVersion) ||
                        typeof body.price!=="string" || !/^(0|[1-9][0-9]{0,11})([.][0-9]{1,12})?$/.test(body.price) || !/[1-9]/.test(body.price)))) return fail(400);
      const db=createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
      const {data,error}=await db.rpc("siduo_so_daily_admin",{p_actor:session.actor,p_expected:reading?null:body.expectedVersion,p_price:reading?null:body.price});
      if(error) return fail(503);
      if(data?.status==="forbidden") return fail(403);
      if(data?.status==="conflict") return fail(409);
      if(data?.status==="invalid") return fail(400);
      if(reading && data?.status==="ok" && data.record) return reply({result:data.record},200,origin);
      if(!reading && data?.status==="stored") return reply({result:{stored:true}},200,origin);
      return fail(503);
    }

    if(action==="algorithm_reference_price") {
      if(origin!=="https://siduoprotocol.com" || endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co") return fail(403);
      if(!session) return fail(401);
      const reading=body.op==="read";
      if((!reading && body.op!=="publish") ||
         Object.keys(body).some(k=>!(reading?["action","admin","session","operation_nonce","op"]:["action","admin","session","operation_nonce","op","settings","expectedVersion"]).includes(k)) ||
         typeof body.operation_nonce!=="string" || !/^[a-f0-9]{32}$/.test(body.operation_nonce) ||
         (!reading && (typeof body.expectedVersion!=="string" || !/^(0|[1-9][0-9]{0,18})$/.test(body.expectedVersion) ||
                        !body.settings || typeof body.settings!=="object" || Array.isArray(body.settings)))) return fail(400);
      const db=createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
      const {data,error}=await db.rpc("siduo_so_algorithm_admin",{p_actor:session.actor,p_expected:reading?null:body.expectedVersion,p_settings:reading?null:body.settings});
      if(error) return fail(503);
      if(data?.status==="forbidden") return fail(403);
      if(data?.status==="conflict") return fail(409);
      if(data?.status==="invalid") return fail(400);
      if(reading && data?.status==="ok" && data.record) return reply({result:data.record},200,origin);
      if(!reading && data?.status==="stored") return reply({result:{stored:true}},200,origin);
      return fail(503);
    }

    if(action==="wallet_binding_stats"){
      if(origin!=="https://siduoprotocol.com" || endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co")return fail(403);
      if(!session)return fail(401);
      if(body.op!=="read" || Object.keys(body).some(k=>!["admin","action","session","operation_nonce","op"].includes(k)) ||
         typeof body.operation_nonce!=="string" || !/^[a-f0-9]{32}$/.test(body.operation_nonce))return fail(400);
      const db=createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
      const {data,error}=await db.rpc("siduo_admin_wallet_stats",{p_actor:session.actor});
      if(error)return fail(503);
      if(data?.status==="forbidden")return fail(403);
      if(data?.status!=="ok" || !data.record)return fail(503);
      return reply({result:data.record},200,origin);
    }
    if(action==="manual_exchange"){
      if(origin!=="https://siduoprotocol.com"||endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co")return fail(403);
      if(!session)return fail(401);
      if(Object.keys(body).some(k=>!["admin","action","session","operation_nonce","op","data"].includes(k))||
         typeof body.operation_nonce!=="string"||!/^[a-f0-9]{32}$/.test(body.operation_nonce))return fail(400);
      const data=exchangeInput("admin",body.op,body.data);
      if(!data)return fail(400);
      const db=createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
      const {data:result,error}=await db.rpc("siduo_manual_exchange",{p_actor:session.actor,p_action:body.op,p_data:data});
      if(error)return fail(exchangeError(error));
      return reply({result},200,origin);
    }
    const nonce = session ? body.operation_nonce : body.nonce;
    const issued = session ? new Date().toISOString() : body.issued;
    if (typeof admin !== "string" || !address.test(admin) ||
        typeof action !== "string" || !["queue","member_directory","member_so_balance","approve","reject","invite_issue","invite_issue_3h","invite_list","invite_revoke","manual_reward_notice","manual_reward_status"].includes(action) ||
        typeof nonce !== "string" || !/^[a-f0-9]{32}$/.test(nonce) ||
        typeof issued !== "string" || !Number.isFinite(Date.parse(issued)) ||
        new Date(issued).toISOString() !== issued || (!session && (typeof signature !== "string" ||
        !/^0x[a-fA-F0-9]{130}$/.test(signature)))) return fail(400);
    const isInvite = action === "invite_issue" || action === "invite_issue_3h";
    const isLedger = action === "invite_list" || action === "invite_revoke";
    if (action === "member_so_balance" && !session) return fail(401);
    if (action === "member_so_balance" ? (id !== null || typeof applicant !== "string" || !address.test(applicant)) :
        action === "member_directory" ? (id !== null || (applicant !== null && (typeof applicant !== "string" || !address.test(applicant)))) :
        (action === "queue" || isInvite || action === "invite_list") ? (id !== null || applicant !== null) :
        action === "invite_revoke" ? (typeof id !== "string" || !uuid.test(id) || applicant !== null) :
        (typeof id !== "string" || !uuid.test(id) || typeof applicant !== "string" ||
          !address.test(applicant) || (!manual && applicant === admin))) return fail(400);
    const age = Date.now()-Date.parse(issued);
    if (age >= 120000 || age < -15000) return fail(401);
    if (!session) {
    const message = [
      "SIDUO Member Review", "Site: "+origin, "Service: "+new URL(endpoint).origin,
      "Chain ID: 56", "Admin: "+admin, "Action: "+action,
      "Application: "+((isLedger ? null : id) ?? "-"), "Applicant: "+(applicant ?? "-"),
      ...(isLedger ? ["Invite ID: "+(id ?? "-")] : []),
      ...(isInvite ? ["Invite: one use, valid for 20 minutes"] : []),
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
      return reply(renewed ? {result,session:renewed} : {result},200,origin);
    }
    const db = createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
    if(manual){
      const {data,error}=await db.rpc("siduo_formal_manual_invite_reward_admin",{
        p_actor:session!.actor,p_invitee:id,p_expected:body.recipient,p_record:action==="manual_reward_notice",
      });
      if(error)return fail(error.message==="ADMIN_REQUIRED"?403:error.message==="REWARD_NOT_ELIGIBLE"?404:503);
      if(!data || data.recipient!==body.recipient || !["not_reported","reported","already_verified"].includes(data.state))return fail(503);
      return success(data);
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
