const productionOrigins = new Set([
  "https://siduoprotocol.com",
  "https://www.siduoprotocol.com",
  "https://siduoprotocol-wq.github.io",
]);
export const allowedOrigins = {
  has(origin: string) {
    return Deno.env.get("SUPABASE_URL") === "https://vzqrbdgdbqfhunuthmiz.supabase.co"
      ? origin === "https://staging.siduoprotocol.com"
      : productionOrigins.has(origin);
  },
};

export function headers(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

export function reply(data: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}

export async function readInput(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const value = await req.json();
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function registrationMessage(
  origin: string, wallet: string, nonce: string, expiresAt: string,
): string {
  const issuedAt = new Date(Date.parse(expiresAt) - 300_000).toISOString();
  return [
    "SIDUO (SO) Wallet Registration",
    "",
    `Domain: ${new URL(origin).host}`,
    `Wallet: ${wallet}`,
    "Network: BNB Smart Chain",
    "Chain ID: 56",
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expiresAt}`,
    "",
    "Purpose: Verify wallet ownership for SIDUO registration.",
    "This signature does not authorize token transfers.",
    "This signature does not grant permission to spend tokens.",
  ].join("\n");
}
