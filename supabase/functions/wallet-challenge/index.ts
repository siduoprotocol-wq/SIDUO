import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://siduoprotocol.com",
  "https://www.siduoprotocol.com",
  "https://siduoprotocol-wq.github.io",
]);
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function headers(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin",
  };
}
function reply(data: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}
function clientIp(req: Request): string | null {
  return req.headers.get("CF-Connecting-IP") ?? req.headers.get("X-Forwarded-For")?.split(",")[0].trim() ?? null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";
  if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY");
    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
    if (!supabaseUrl || !serviceKey || !turnstileSecret) return reply({ error: "Server configuration error" }, 500, origin);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "Invalid JSON" }, 400, origin); }
    const wallet = String(body.wallet ?? "").toLowerCase();
    const chainId = Number(body.chainId);
    const token = String(body.turnstileToken ?? "");
    if (!/^0x[a-f0-9]{40}$/.test(wallet)) return reply({ error: "Invalid wallet address" }, 400, origin);
    if (chainId !== 56) return reply({ error: "Please use BNB Smart Chain" }, 400, origin);
    if (!token || token.length > 4096) return reply({ error: "Turnstile verification required" }, 400, origin);

    const form = new URLSearchParams({ secret: turnstileSecret, response: token });
    const ip = clientIp(req);
    if (ip) form.set("remoteip", ip);
    const verification = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (!verification.ok) return reply({ error: "Captcha verification failed" }, 400, origin);
    const result = await verification.json();
    const expectedHost = new URL(origin).hostname;
    if (result.success !== true || result.hostname !== expectedHost) return reply({ error: "Captcha verification failed" }, 403, origin);

    const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const nonce = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const message = [
      "SIDUO (SO) Wallet Registration",
      "",
      `Domain: ${new URL(origin).host}`,
      `Wallet: ${wallet}`,
      "Network: BNB Smart Chain",
      "Chain ID: 56",
      `Nonce: ${nonce}`,
      `Issued At: ${new Date().toISOString()}`,
      `Expiration Time: ${expiresAt}`,
      "",
      "Purpose: Verify wallet ownership for SIDUO registration.",
      "This signature does not authorize token transfers.",
      "This signature does not grant permission to spend tokens.",
    ].join("\\n");

    const { error } = await supabase.rpc("issue_wallet_challenge", {
      p_wallet: wallet, p_nonce: nonce, p_message: message, p_expires_at: expiresAt,
    });
    if (error) {
      if (error.message?.includes("RATE_LIMITED")) return reply({ error: "Please wait before requesting another signature" }, 429, origin);
      console.error("Challenge database error:", error.message);
      return reply({ error: "Unable to create wallet challenge" }, 500, origin);
    }
    return reply({ success: true, wallet, chainId: 56, nonce, message, expires_at: expiresAt }, 200, origin);
  } catch (error) {
    console.error("wallet-challenge error:", error);
    return reply({ error: "Internal server error" }, 500, origin);
  }
});
