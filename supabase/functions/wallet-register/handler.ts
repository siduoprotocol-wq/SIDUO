import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { allowedOrigins, headers, readInput, registrationMessage, reply } from "../_shared/registration.ts";
import { recoverMessageAddress } from "npm:viem@2.58.13";

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value.trim());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function handleRegistration(req: Request): Promise<Response> {
  const origin = req.headers.get("Origin");
  if (!origin || !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: headers(origin) });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY");
    if (!supabaseUrl || !serviceKey) return reply({ error: "Server configuration error" }, 500, origin);

    const body = await readInput(req);
    if (!body) return reply({ error: "Invalid JSON request" }, 400, origin);
    const wallet = typeof body.wallet_address === "string" ? body.wallet_address.toLowerCase() : "";
    const chainId = body.chain_id;
    const nonce = typeof body.nonce === "string" ? body.nonce : "";
    const signature = typeof body.signature === "string" ? body.signature : "";
    const inviteCode = (typeof body.invite_code === "string" ? body.invite_code : "").trim();

    if (!/^0x[a-f0-9]{40}$/.test(wallet)) return reply({ error: "Invalid wallet address" }, 400, origin);
    if (chainId !== 56) return reply({ error: "Please switch to BNB Smart Chain" }, 400, origin);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nonce)) return reply({ error: "Invalid registration nonce" }, 400, origin);
    if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) return reply({ error: "Invalid wallet signature" }, 400, origin);
    if (!inviteCode || inviteCode.length > 80) return reply({ error: "A valid invitation code is required" }, 400, origin);

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: challenge, error: challengeError } = await supabase
      .from("wallet_challenges")
      .select("nonce, message, expires_at")
      .eq("wallet_address", wallet)
      .maybeSingle();

    if (challengeError) {
      console.error("Challenge lookup error:", challengeError.message);
      return reply({ error: "Could not verify wallet challenge" }, 500, origin);
    }
    const expiration = Date.parse(challenge?.expires_at ?? "");
    if (!challenge || challenge.nonce !== nonce || !Number.isFinite(expiration) || expiration <= Date.now()) {
      return reply({ error: "Challenge expired or invalid. Please request a new one." }, 400, origin);
    }
    // Match the complete server-generated message, including the exact origin,
    // wallet, nonce, BSC chain and expiry. PostgreSQL returns timestamps in UTC.
    if (challenge.message !== registrationMessage(origin, wallet, nonce, new Date(expiration).toISOString())) {
      return reply({ error: "Wallet challenge does not match this registration" }, 401, origin);
    }

    let recoveredAddress: string;
    try {
      recoveredAddress = await recoverMessageAddress({
        message: challenge.message,
        signature: signature as `0x${string}`,
      });
    } catch {
      return reply({ error: "Wallet signature verification failed" }, 401, origin);
    }
    if (recoveredAddress.toLowerCase() !== wallet) {
      return reply({ error: "Wallet signature does not match" }, 401, origin);
    }

    const inviteHash = await sha256Hex(inviteCode);
    const { data, error } = await supabase.rpc("complete_wallet_registration", {
      p_wallet: wallet,
      p_nonce: nonce,
      p_invite_code_hash: inviteHash,
    });

    if (error) {
      const message = error.message ?? "";
      if (message.includes("INVITE_INVALID_OR_EXHAUSTED")) {
        return reply({ error: "Invitation code is invalid, inactive, expired, or fully used." }, 403, origin);
      }
      if (message.includes("WALLET_ALREADY_REGISTERED")) {
        return reply({ error: "This wallet has already registered." }, 409, origin);
      }
      if (message.includes("CHALLENGE_INVALID_OR_EXPIRED")) {
        return reply({ error: "Challenge expired or already used. Please request a new one." }, 400, origin);
      }
      console.error("Registration RPC error:", message);
      return reply({ error: "Registration could not be completed." }, 500, origin);
    }

    const registration = Array.isArray(data) ? data[0] : data;
    if (!registration?.registration_id || registration.status !== "pending") {
      return reply({ error: "Registration could not be confirmed." }, 500, origin);
    }
    return reply({
      success: true,
      message: "Registration submitted for review.",
      registration: {
        id: registration.registration_id,
        wallet_address: wallet,
        status: registration.status,
        reward_amount: registration.reward_amount,
        created_at: registration.created_at,
      },
    }, 200, origin);
  } catch (error) {
    console.error("Registration error:", error);
    return reply({ error: "Unexpected server error" }, 500, origin);
  }
}
