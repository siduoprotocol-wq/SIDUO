import assert from "node:assert/strict";
const origin = "https://siduoprotocol.com";
const rest = "http://127.0.0.1:3355";
const encoder = new TextEncoder();
function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
async function localToken() {
  const key = await crypto.subtle.importKey("raw", encoder.encode("siduo-local-only-test-signing-secret-123456"),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const header = base64(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = base64(encoder.encode(JSON.stringify({ role: "service_role", exp: Math.floor(Date.now()/1000)+600 })));
  const data = header + "." + payload;
  return data + "." + base64(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data))));
}

export async function installLocalServices() {
  // Only CI test credentials and in-memory accounts. No blockchain or Supabase project.
  Deno.env.set("SUPABASE_URL", rest);
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", await localToken());
  Deno.env.set("TURNSTILE_SECRET_KEY", "test");
  Deno.env.set("MEMBER_SESSION_SECRET", (crypto.randomUUID()+crypto.randomUUID()).replaceAll("-", ""));
  const fetchLocal = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    if (req.url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      const token = new URLSearchParams(await req.text()).get("response");
      return Response.json({ success: token !== "fail", hostname: token === "bad-host" ? "test.invalid" : new URL(origin).hostname });
    }
    const target = new URL(req.url);
    assert.equal(target.origin, rest);
    assert.ok(target.pathname.startsWith("/rest/v1/"));
    target.pathname = target.pathname.slice("/rest/v1".length);
    return await fetchLocal(target, {
      method: req.method, headers: req.headers,
      body: req.body ? await req.arrayBuffer() : undefined,
    });
  };
  return () => { globalThis.fetch = fetchLocal; };
}
