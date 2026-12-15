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
  } finally {
    restore();
  }
});
