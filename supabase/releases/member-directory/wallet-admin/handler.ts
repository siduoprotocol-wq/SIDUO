import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { allowedOrigins, headers, readInput, reply } from "../_shared/registration.ts";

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
    const { admin, action, id, applicant, nonce, issued, signature } = body;
    if (typeof admin !== "string" || !address.test(admin) ||
        typeof action !== "string" || !["queue","member_directory","approve","reject","invite_issue","invite_issue_3h","invite_list","invite_revoke"].includes(action) ||
        typeof nonce !== "string" || !/^[a-f0-9]{32}$/.test(nonce) ||
        typeof issued !== "string" || !Number.isFinite(Date.parse(issued)) ||
        new Date(issued).toISOString() !== issued || typeof signature !== "string" ||
        !/^0x[a-fA-F0-9]{130}$/.test(signature)) return fail(400);
    const isInvite = action === "invite_issue" || action === "invite_issue_3h";
    const isLedger = action === "invite_list" || action === "invite_revoke";
    if (action === "member_directory" ? (id !== null || (applicant !== null && (typeof applicant !== "string" || !address.test(applicant)))) :
        (action === "queue" || isInvite || action === "invite_list") ? (id !== null || applicant !== null) :
        action === "invite_revoke" ? (typeof id !== "string" || !uuid.test(id) || applicant !== null) :
        (typeof id !== "string" || !uuid.test(id) || typeof applicant !== "string" ||
          !address.test(applicant) || applicant === admin)) return fail(400);
    const age = Date.now()-Date.parse(issued);
    if (age >= 120000 || age < -15000) return fail(401);
    const message = [
      "SIDUO Member Review", "Site: "+origin, "Service: "+new URL(endpoint).origin,
      "Chain ID: 56", "Admin: "+admin, "Action: "+action,
      "Application: "+((isLedger ? null : id) ?? "-"), "Applicant: "+(applicant ?? "-"),
      ...(isLedger ? ["Invite ID: "+(id ?? "-")] : []),
      ...(isInvite ? [action === "invite_issue_3h" ? "Invite: one use, valid for 180 minutes" : "Invite: one use, valid for 60 minutes"] : []),
      "Nonce: "+nonce, "Issued At: "+issued, "Valid for 120 seconds. No token transfers or approvals.",
    ].join("\n");
    try {
      const signer = await recoverMessageAddress({message,signature:signature as `0x${string}`});
      if (signer.toLowerCase() !== admin) return fail(401);
    } catch { return fail(401); }
    const db = createClient(endpoint,key,{auth:{autoRefreshToken:false,persistSession:false}});
    if (action === "member_directory") {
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
      return reply({result:data},200,origin);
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
      return reply({result:data},200,origin);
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
      return reply({result:{code,expiresAt:data.expiresAt}},200,origin);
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
    return reply({result:data},200,origin);
  } catch { return fail(503); }
}
