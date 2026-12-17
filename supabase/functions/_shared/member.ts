import { getAddress } from "npm:viem@2.58.13";

export function memberSecret() {
  const value = Deno.env.get("MEMBER_SESSION_SECRET");
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) return null;
  return new TextEncoder().encode(value);
}

// EIP-4361 for the member status view only. Never reuse a registration message.
export function loginMessage(origin: string, wallet: string, nonce: string, expires: string) {
  return [
    new URL(origin).host + " wants you to sign in with your Ethereum account:",
    getAddress(wallet), "",
    "Sign in to SIDUO to view your registration status. No transfers or token approvals.", "",
    "URI: " + origin + "/portal/member/",
    "Version: 1", "Chain ID: 56", "Nonce: " + nonce,
    "Issued At: " + new Date(Date.parse(expires) - 300000).toISOString(),
    "Expiration Time: " + expires,
  ].join("\n");
}
