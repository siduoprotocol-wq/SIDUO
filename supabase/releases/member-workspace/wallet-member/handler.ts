import { readMemberSo } from "./member-so.mjs";
import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { jwtVerify, SignJWT } from "npm:jose@6.1.0";
import { allowedOrigins, headers, readInput, reply } from "../_shared/registration.ts";
import { loginMessage, memberSecret } from "../_shared/member.ts";

const issuer = "siduo:member-status";
const statusScope = "self:registration";
const referralScope = "self:registration+referral";
const legacyStatement = "Sign in to SIDUO to view your registration status. No transfers or token approvals.";
const referralStatement = "Sign in to SIDUO to view your status and create personal invitation links during this session. No transfers or token approvals.";
const walletPattern = /^0x[a-f0-9]{40}$/;

export async function handleMember(req: Request): Promise<Response> {
  const origin = req.headers.get("Origin") ?? "";
  if (!allowedOrigins.has(origin)) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
  const fail = (status: number) => reply({ error: "Member request rejected" }, status, origin);
  if (req.method !== "POST") return fail(405);
  try {
    const key = memberSecret();
    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY");
    if (!key || !url || !service) return fail(503);
    const body = await readInput(req);
    if (!body) return fail(400);
    const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
    let wallet: string;
    let session: string;
    let expires: number;

    const readOwn=body.action==="member_assets"||body.action==="member_invite_history"||body.action==="member_announcements"||body.action==="member_reward_history";
    if(readOwn){
      if(Object.keys(body).some(k=>k!=="action"&&k!=="session")||typeof body.session!=="string"||body.session.length>2048)return fail(400);
      let user: string;
      try{
        const {payload}=await jwtVerify(body.session,key,{issuer,audience:origin,algorithms:["HS256"],maxTokenAge:300,requiredClaims:["iat","exp","sub"]});
        if((payload.scope!==statusScope&&payload.scope!==referralScope)||!payload.sub||!walletPattern.test(payload.sub))return fail(401);
        user=payload.sub;
      }catch{return fail(401);}
      if(body.action==="member_assets"){
        const {data,error}=await db.from("registrations").select("status").eq("wallet_address",user).eq("chain_id",56).maybeSingle();
        if(error)return fail(503);
        if(!data)return fail(404);
        const balanceRaw=await readMemberSo(user);
        if(balanceRaw===null)return fail(503);
        return reply({wallet:user,balanceRaw,checkedAt:new Date().toISOString()},200,origin);
      }
      if(body.action==="member_reward_history"){
        const {data,error}=await db.rpc("member_own_referral_rewards",{p_member:user});
        if(error)return fail(error.message==="MEMBER_REQUIRED"?403:503);
        return reply({rewards:data},200,origin);
      }
      if(body.action==="member_announcements"){
        const {data,error}=await db.rpc("member_announcements_feed",{p_member:user});
        if(error)return fail(error.message==="MEMBER_REQUIRED"?403:503);
        return reply({announcements:data},200,origin);
      }
      const {data,error}=await db.rpc("member_own_invitation_history",{p_wallet:user});
      if(error)return fail(error.message==="MEMBER_REQUIRED"?403:503);
      return reply({history:data},200,origin);
    }
    const sessionReferral = body.action === "referral_issue_in_session";
    if (sessionReferral || body.action === "referral_issue") {
      if (sessionReferral) {
        if (Object.keys(body).some(k=>!["action","session","nonce"].includes(k))
          || typeof body.session !== "string" || body.session.length > 2048
          || typeof body.nonce !== "string" || !/^[a-f0-9]{32}$/.test(body.nonce)) return fail(400);
        try {
          const {payload}=await jwtVerify(body.session,key,{
            issuer,audience:origin,algorithms:["HS256"],maxTokenAge:300,requiredClaims:["iat","exp","sub"],
          });
          if (payload.scope !== referralScope || !payload.sub || !walletPattern.test(payload.sub)) return fail(401);
          return await issueReferral(payload.sub,body.nonce,new Date().toISOString());
        } catch { return fail(401); }
      }
      const { wallet, nonce, issued, signature, session } = body;
      if (Object.keys(body).some(k => !["action","wallet","nonce","issued","signature","session"].includes(k))
          || typeof wallet !== "string" || !walletPattern.test(wallet)
          || typeof nonce !== "string" || !/^[0-9a-f]{32}$/.test(nonce)
          || typeof issued !== "string" || !Number.isFinite(Date.parse(issued))
          || new Date(issued).toISOString() !== issued
          || typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)
          || typeof session !== "string" || session.length > 2048) return fail(400);
      const age = Date.now()-Date.parse(issued);
      if (age >= 120000 || age < -15000) return fail(401);
      const message = [
        "SIDUO Member Invitation", "Site: "+origin, "Service: "+new URL(url).origin,
        "Chain ID: 56", "Member: "+wallet, "Action: issue one invitation valid for 180 minutes",
        "Nonce: "+nonce, "Issued At: "+issued, "Valid for 120 seconds. No token transfers or approvals.",
      ].join("\n");
      try {
        const { payload } = await jwtVerify(session,key,{
          issuer,audience:origin,algorithms:["HS256"],maxTokenAge:300,requiredClaims:["iat","exp","sub"],
        });
        if (payload.scope !== statusScope || payload.sub !== wallet) return fail(401);
        const signer = await recoverMessageAddress({message,signature:signature as `0x${string}`});
        if (signer.toLowerCase() !== wallet) return fail(401);
      } catch { return fail(401); }
      return await issueReferral(wallet,nonce,issued);
    }
    async function issueReferral(wallet: string, nonce: string, issued: string) {
      const hex = (bytes: Uint8Array) => Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
      const code = hex(crypto.getRandomValues(new Uint8Array(32)));
      const hash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
      const { data,error } = await db.rpc("issue_member_referral",{
        p_wallet:wallet,p_nonce:nonce,p_issued_at:issued,p_code_hash:hash,
      });
      if (error) {
        if (error.message === "REFERRAL_NOT_APPROVED") return fail(403);
        if (error.message === "REFERRAL_ALREADY_ACTIVE" || error.message === "REFERRAL_REPLAY") return fail(409);
        if (error.message === "REFERRAL_EXPIRED") return fail(401);
        return fail(503);
      }
      if (!data || typeof data.expiresAt !== "string") return fail(503);
      return reply({code,expiresAt:data.expiresAt},200,origin);
    }

    const scopedLogin = body.action === "login_with_referrals";
    const isLogin = scopedLogin || body.action === "login";
    if (isLogin) {
      const { nonce, signature } = body;
      wallet = typeof body.wallet === "string" ? body.wallet.toLowerCase() : "";
      if (!walletPattern.test(wallet) || body.chainId !== 56 ||
          typeof nonce !== "string" || !/^[0-9a-f]{32}$/.test(nonce) ||
          typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return fail(400);
      const { data, error } = await db.from("wallet_challenges").select("message,nonce,expires_at")
        .eq("wallet_address", wallet).maybeSingle();
      if (error) return fail(503);
      const end = Date.parse(data?.expires_at ?? "");
      if (!data || data.nonce !== nonce || !Number.isFinite(end) || end <= Date.now() ||
          data.message !== loginMessage(origin, wallet, nonce, new Date(end).toISOString())) return fail(401);
      try {
        const signer = await recoverMessageAddress({ message: scopedLogin ? data.message.replace(legacyStatement,referralStatement) : data.message, signature: signature as `0x${string}` });
        if (signer.toLowerCase() !== wallet) return fail(401);
      } catch { return fail(401); }
      // The locked delete decides the winner of concurrent login attempts.
      const used = await db.rpc("consume_wallet_challenge", { p_wallet: wallet, p_nonce: nonce });
      if (used.error) return fail(503);
      if (used.data?.length !== 1 || used.data[0].valid !== true ||
          used.data[0].message !== data.message) return fail(401);
      expires = Math.floor(Date.now() / 1000) + 300;
      session = await new SignJWT({ scope: scopedLogin ? referralScope : statusScope })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer(issuer).setAudience(origin).setSubject(wallet).setIssuedAt()
        .setExpirationTime(expires).setJti(crypto.randomUUID()).sign(key);
    } else if (body.action === "status") {
      // Never let a client-supplied address select another member.
      if (Object.keys(body).some(k => k !== "action" && k !== "session") ||
          typeof body.session !== "string" || body.session.length > 2048) return fail(400);
      session = body.session;
      try {
        const { payload } = await jwtVerify(session, key, {
          issuer, audience: origin, algorithms: ["HS256"], maxTokenAge: 300,
          requiredClaims: ["iat", "exp", "sub"],
        });
        if ((payload.scope !== statusScope && payload.scope !== referralScope) || !payload.exp ||
            !payload.sub || !walletPattern.test(payload.sub)) return fail(401);
        wallet = payload.sub;
        expires = payload.exp;
      } catch { return fail(401); }
    } else return fail(400);

    const result = await db.from("registrations").select("status,created_at,reviewed_at")
      .eq("wallet_address", wallet).eq("chain_id", 56).maybeSingle();
    if (result.error) return fail(503);
    if (!result.data) return fail(404);
    return reply({ wallet, registration: result.data, expires_at: expires * 1000,
      ...(isLogin ? { session } : {}) }, 200, origin);
  } catch {
    return fail(503);
  }
}

