import { SignJWT } from "npm:jose@6.1.0";
import { handleMember } from "../functions/wallet-member/handler.ts";
import { installLocalServices } from "./local-services.ts";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "npm:viem@2.58.13/accounts";
import { handleChallenge } from "../functions/wallet-challenge/handler.ts";
import { handleRegistration } from "../functions/wallet-register/handler.ts";

const origin = "https://siduoprotocol.com";
function request(body: unknown, site = origin, method = "POST") {
  return new Request("http://localhost/test", {
    method,
    headers: { Origin: site, "Content-Type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

Deno.test("signed BSC registration against local PostgREST and PostgreSQL", async t => {
  const restore = await installLocalServices();
  try {
    const account = privateKeyToAccount(generatePrivateKey());
    const other = privateKeyToAccount(generatePrivateKey());
    const issue = { wallet: account.address, chainId: 56, turnstileToken: "ok" };
    await t.step("CORS preflight and rejection of untrusted origins", async () => {
      for (const handler of [handleChallenge, handleRegistration]) {
        const preflight = await handler(request(null, origin, "OPTIONS"));
        assert.equal(preflight.status, 200);
        assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
        const blocked = await handler(request(null, origin + ".invalid"));
        assert.equal(blocked.status, 403);
        assert.equal(blocked.headers.get("access-control-allow-origin"), null);
        assert.equal((await handler(request(null))).status, 400);
      }
    });
    await t.step("wrong chain, failed captcha and wrong captcha hostname", async () => {
      assert.equal((await handleChallenge(request({ ...issue, chainId: 1 }))).status, 400);
      for (const token of ["fail", "bad-host"]) {
        assert.equal((await handleChallenge(request({ ...issue, turnstileToken: token }))).status, 403);
      }
    });
    const response = await handleChallenge(request(issue));
    const challenge = await response.json();
    assert.equal(response.status, 200, JSON.stringify(challenge));
    assert.equal(challenge.wallet, account.address.toLowerCase());
    assert.ok(challenge.message.includes("\nDomain: siduoprotocol.com\n"));
    assert.ok(challenge.message.includes("\nNonce: " + challenge.nonce + "\n"));
    const signature = await account.signMessage({ message: challenge.message });
    const data = { wallet_address: account.address, chain_id: 56, nonce: challenge.nonce,
      signature, invite_code: "  test-invite-01  " };
    await t.step("wrong signer, origin, nonce or invite cannot register", async () => {
      const wrong = await other.signMessage({ message: challenge.message });
      assert.equal((await handleRegistration(request({ ...data, signature: wrong }))).status, 401);
      assert.equal((await handleRegistration(request(data,"https://www.siduoprotocol.com"))).status, 401);
      assert.equal((await handleRegistration(request({ ...data, nonce: "wrong" }))).status, 400);
      assert.equal((await handleRegistration(request({ ...data, nonce: crypto.randomUUID() }))).status, 400);
      assert.equal((await handleRegistration(request({ ...data, invite_code: ["test-invite-01"] }))).status, 400);
      assert.equal((await handleRegistration(request({ ...data, chain_id: [56] }))).status, 400);
      assert.equal((await handleRegistration(request({ ...data, invite_code: "invalid" }))).status, 403);
    });
    await t.step("valid signature and invite create a pending record with CORS", async () => {
      const res = await handleRegistration(request(data));
      const body = await res.json();
      assert.equal(res.status, 200, JSON.stringify(body));
      assert.equal(res.headers.get("access-control-allow-origin"), origin);
      assert.equal(body.success, true);
      assert.equal(body.registration.wallet_address, account.address.toLowerCase());
      assert.equal(body.registration.status, "pending");
      assert.equal(body.registration.reward_amount, 10);
      assert.ok(body.registration.id);
    });
    await t.step("the same signed message cannot be used twice", async () => {
      assert.equal((await handleRegistration(request(data))).status, 400);
    });
    await t.step("sign-in is separate from registration and verifies the exact account and origin", async () => {
      const loginChallenge = await (await handleChallenge(request({ ...issue, purpose: "member-login" }))).json();
      assert.ok(loginChallenge.message.includes("Sign in to SIDUO"));
      const login = { action: "login", wallet: account.address, chainId: 56, nonce: loginChallenge.nonce,
        signature: await account.signMessage({ message: loginChallenge.message }) };
      const wrong = await other.signMessage({ message: loginChallenge.message });
      assert.equal((await handleMember(request({ ...login, signature: wrong }))).status, 401);
      assert.equal((await handleMember(request({ ...login, signature }))).status, 401);
      assert.equal((await handleMember(request(login,"https://www.siduoprotocol.com"))).status, 401);
      assert.equal((await handleRegistration(request({ ...data, nonce: login.nonce, signature: login.signature }))).status, 400);
      const attempts = await Promise.all([handleMember(request(login)),handleMember(request(login))]);
      assert.deepEqual(attempts.map(r => r.status).sort(), [200,401]);
      const success = attempts.find(r => r.ok)!;
      assert.equal(success.headers.get("cache-control"),"no-store");
      const view = await success.json();
      assert.equal(view.wallet,account.address.toLowerCase());
      assert.equal(view.registration.status,"pending");
      assert.deepEqual(Object.keys(view.registration).sort(), ["created_at","reviewed_at","status"]);
      assert.equal((await handleMember(request(login))).status,401);
      const query = { action: "status", session: view.session };
      const current = await handleMember(request(query));
      assert.equal(current.status,200);
      assert.deepEqual((await current.json()).registration,view.registration);
      assert.equal((await handleMember(request({ ...query, wallet: other.address }))).status,400);
      assert.equal((await handleMember(request({ ...query, session: view.session+"x" }))).status,401);
      assert.equal((await handleMember(request(query,"https://www.siduoprotocol.com"))).status,401);
      assert.equal((await handleMember(request(query,"https://example.invalid"))).status,403);
      const secret = Deno.env.get("MEMBER_SESSION_SECRET")!;
      const now = Math.floor(Date.now()/1000);
      assert.ok(view.expires_at <= (now+300)*1000 && view.expires_at > now*1000);
      const expired = await new SignJWT({ scope: "self:registration" })
        .setProtectedHeader({alg:"HS256",typ:"JWT"}).setIssuer("siduo:member-status")
        .setSubject(view.wallet).setAudience(origin).setIssuedAt(now-100).setExpirationTime(now-1)
        .sign(new TextEncoder().encode(secret));
      assert.equal((await handleMember(request({action:"status",session:expired}))).status,401);
      Deno.env.delete("MEMBER_SESSION_SECRET");
      try { assert.equal((await handleMember(request(query))).status,503); }
      finally { Deno.env.set("MEMBER_SESSION_SECRET", secret); }
    });
    await t.step("unregistered signer receives no session or application", async () => {
      const challenge = await (await handleChallenge(request({ ...issue, wallet: other.address, purpose: "member-login" }))).json();
      const response = await handleMember(request({ action: "login", wallet: other.address, chainId: 56,
        nonce: challenge.nonce, signature: await other.signMessage({ message: challenge.message }) }));
      assert.equal(response.status,404);
      assert.equal((await response.json()).session,undefined);
    });
  } finally {
    restore();
  }
});
