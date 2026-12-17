import { memberSecret, loginMessage } from "../_shared/member.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { allowedOrigins, headers, readInput, registrationMessage, reply } from "../_shared/registration.ts";
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function clientIp(req: Request): string | null {
  return req.headers.get("CF-Connecting-IP") ?? req.headers.get("X-Forwarded-For")?.split(",")[0].trim() ?? null;
}

export async function handleChallenge(req: Request): Promise<Response> {
  const origin = req.headers.get("Origin") ?? "";
  if (!allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY");
    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
    if (!supabaseUrl || !serviceKey || !turnstileSecret) return reply({ error: "Server configuration error" }, 500, origin);

    const body = await readInput(req);
    if (!body) return reply({ error: "Invalid JSON request" }, 400, origin);
    const login = body.purpose === "member-login";
    if (body.purpose !== undefined && !login && body.purpose !== "registration") {
      return reply({ error: "Unknown purpose" }, 400, origin);
    }
    if (login && !memberSecret()) return reply({ error: "Login unavailable" }, 503, origin);
    const wallet = typeof body.wallet === "string" ? body.wallet.toLowerCase() : "";
    const chainId = body.chainId;
    const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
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
    const nonce = login ? crypto.randomUUID().replaceAll("-", "") : crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const message = (login ? loginMessage : registrationMessage)(origin, wallet, nonce, expiresAt);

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
}
