import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { jwtVerify, SignJWT } from "npm:jose@6.1.0";
import { allowedOrigins, headers, readInput, reply } from "../_shared/registration.ts";
import { loginMessage, memberSecret } from "../_shared/member.ts";

const issuer = "siduo:member-status";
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

    if (body.action === "login") {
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
        const signer = await recoverMessageAddress({ message: data.message, signature: signature as `0x${string}` });
        if (signer.toLowerCase() !== wallet) return fail(401);
      } catch { return fail(401); }
      // The locked delete decides the winner of concurrent login attempts.
      const used = await db.rpc("consume_wallet_challenge", { p_wallet: wallet, p_nonce: nonce });
      if (used.error) return fail(503);
      if (used.data?.length !== 1 || used.data[0].valid !== true ||
          used.data[0].message !== data.message) return fail(401);
      expires = Math.floor(Date.now() / 1000) + 300;
      session = await new SignJWT({ scope: "self:registration" })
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
        if (payload.scope !== "self:registration" || !payload.exp ||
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
      ...(body.action === "login" ? { session } : {}) }, 200, origin);
  } catch {
    return fail(503);
  }
}
