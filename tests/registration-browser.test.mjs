import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

let browser;
const origin = "https://siduoprotocol.com";
const memberPath = "/portal/member/index.html";
before(async () => {
  browser = await chromium.launch({ channel: "chrome", args: ["--host-resolver-rules=MAP * ~NOTFOUND"] });
});
after(async () => await browser?.close());

async function openPage(t, mode, path = "/register.html") {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const calls = [], requests = [], errors = [];
  const account = privateKeyToAccount(generatePrivateKey());
  const address = account.address.toLowerCase();
  const next = "0x" + "2".repeat(40);
  page.on("pageerror", error => errors.push(error.message));
  await page.exposeFunction("testWallet", async ({ method, params }) => {
    calls.push(method);
    if (method === "eth_chainId") return "0x38";
    if (["eth_accounts", "eth_requestAccounts"].includes(method)) return [address];
    if (method !== "personal_sign" || params[1] !== address) throw new Error("Unexpected wallet request");
    return account.signMessage({ message: { raw: params[0] } });
  });
  await page.addInitScript(({ mode, next }) => {
    const listeners = {};
    window.ethereum = {
      on(name, fn) { listeners[name] = fn; },
      async request(req) {
        const result = await window.testWallet(req);
        if (req.method === "personal_sign") {
          if (mode === "account") listeners.accountsChanged([next]);
          if (mode === "network") listeners.chainChanged("0x1");
          if (mode === "cancel") throw Object.assign(new Error(), { code: 4001 });
        }
        return result;
      },
    };
    window.changeAccount = () => listeners.accountsChanged([next]);
  }, { mode, next });
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const name = url.pathname;
    requests.push(name);
    if (url.origin === origin && ["/register.html", "/portal/member/index.html"].includes(name)) {
      return route.fulfill({ path: "." + name, contentType: "text/html; charset=utf-8" });
    }
    if (url.origin === origin && ["/registration.js", "/portal/member/member.js"].includes(name)) {
      const pageJS = readFileSync("." + name, "utf8");
      // Activating only the in-memory copy keeps every checked-in page closed.
      const enabled = pageJS.replace("const config = null;",
        'const config = {endpoint: "https://test.invalid", siteKey: "dummy", publishableKey: "dummy"};');
      return route.fulfill({ body: mode === "closed" ? pageJS : enabled, contentType: "application/javascript; charset=utf-8" });
    }
    if (url.href === "https://challenges.cloudflare.com/turnstile/v0/api.js") {
      return route.fulfill({ body: "window.turnstile = { reset() {} };", contentType: "application/javascript" });
    }
    if (url.origin === "https://test.invalid" && /^\/functions\/v1\/wallet-(register|challenge|member)$/.test(name)) {
      const result = await fetch("http://127.0.0.1:3388" + name, {
        method: req.method(), body: req.postData(),
        headers: { Origin: req.headers().origin ?? origin, "Content-Type": "application/json" },
      });
      const data = await result.json();
      if (mode === "tamper" && data.message) data.message += "\nUnexpected instruction";
      if (mode === "switch" && data.nonce) await page.evaluate(() => window.changeAccount());
      return route.fulfill({ status: result.status, json: data,
        headers: { "Access-Control-Allow-Origin": result.headers.get("access-control-allow-origin") ?? "" } });
    }
    return route.abort();
  });
  await page.goto(origin + path);
  t.after(() => assert.deepEqual(errors, []));
  return { page, calls, requests, address };
}

async function attempt(t, mode) {
  const state = await openPage(t, mode);
  const { page } = state;
  await page.click("#connectBtn");
  await page.waitForFunction(() => document.querySelector("#wallet").value.length === 42);
  await page.fill("#inviteCode", mode === "invite" ? "bad-invite" : "browser-invite");
  await page.evaluate(token => window.onTurnstileSuccess(token), mode === "captcha" ? "fail" : "ok");
  await page.evaluate(() => {
    document.querySelector("#registerBtn").click();
    document.querySelector("#registerBtn").click();
  });
  return state;
}

for (const path of ["/register.html", "/portal/member/index.html"]) {
  test("closed build: no wallet requests, captcha, or API calls on " + path, async t => {
    const { page, calls, requests } = await openPage(t,"closed",path);
    assert.ok(await page.isDisabled("#connectBtn"));
    assert.ok(await page.isDisabled("input[id^=invite]"));
    if (path === "/register.html") {
      assert.ok(await page.isDisabled("#registerBtn"));
      await page.click("#langBtn");
      assert.match(await page.textContent("#status"), /closed/);
    } else {
      assert.equal(await page.isVisible("#memberAccess"),false);
      const back = await page.locator("nav a").getAttribute("href");
      assert.equal(new URL(back, page.url()).pathname, "/");
    }
    assert.deepEqual(calls, []);
    assert.ok(requests.every(p => [path, "/registration.js", "/portal/member/member.js", "/favicon.ico"].includes(p)));
  });
}
for (const [mode, expected] of [
  ["captcha","人机验证失败"], ["tamper","签名消息校验失败"], ["switch","账户或网络已改变"],
  ["account","账户或网络已改变"], ["network","账户或网络已改变"], ["cancel","已取消签名"],
  ["invite","邀请码无效"],
]) {
  test("registration interruption: " + mode, async t => {
    const { page, calls, requests } = await attempt(t, mode);
    await page.locator("#status", { hasText: expected }).waitFor();
    await page.waitForFunction(() => !document.querySelector("#connectBtn").disabled);
    assert.ok(await page.isDisabled("#registerBtn"));
    assert.equal(requests.filter(p => p.endsWith("wallet-register")).length, mode === "invite" ? 1 : 0);
    assert.equal(calls.filter(m => m === "personal_sign").length,
      ["captcha","tamper","switch"].includes(mode) ? 0 : 1);
  });
}
test("Chrome to database: one signed pending application, locked after success, reset on change", async t => {
  const { page, calls, requests } = await attempt(t, "success");
  await page.locator("#status", { hasText: "等待管理员审核" }).waitFor();
  await page.evaluate(() => window.onTurnstileSuccess("new-token"));
  await page.click("#langBtn");
  assert.match(await page.textContent("#status"), /submitted for review/);
  assert.ok(await page.isDisabled("#registerBtn"));
  assert.ok(await page.isDisabled("#inviteCode"));
  assert.equal(await page.inputValue("#inviteCode"), "");
  assert.equal(requests.filter(p => p.endsWith("wallet-register")).length,1);
  assert.equal(calls.filter(m => m === "personal_sign").length,1);
  await page.evaluate(() => window.changeAccount());
  assert.ok(await page.isDisabled("#registerBtn"));
  assert.equal(await page.inputValue("#wallet"), "");
  assert.equal(await page.isEnabled("#inviteCode"), true);
});

async function signIn(page) {
  await page.evaluate(() => window.memberVerified("ok"));
  await page.click("#login");
}
for (const [mode, notice] of [
  ["unregistered","暂无注册申请"],["tamper","消息校验失败"],
  ["account","已改变"],["network","已改变"],["cancel","已取消"],
]) {
  test("member login: " + mode, async t => {
    const { page, calls, requests } = await openPage(t, mode, memberPath);
    await signIn(page);
    await page.locator("#memberNotice", {hasText:notice}).waitFor();
    assert.ok(await page.isHidden("#memberView"));
    assert.equal(await page.textContent("#account"), "");
    assert.equal(calls.filter(x => x === "personal_sign").length, mode === "tamper" ? 0 : 1);
    assert.equal(requests.filter(x => x.endsWith("wallet-member")).length,mode === "unregistered" ? 1 : 0);
  });
}
test("registered member can sign in, refresh without signing, log out and clear on wallet change", async t => {
  const { page, calls, requests, address } = await openPage(t,"member");
  await page.click("#connectBtn");
  await page.waitForFunction(() => document.querySelector("#wallet").value.length === 42);
  await page.fill("#inviteCode","member-invite");
  await page.evaluate(() => window.onTurnstileSuccess("ok"));
  await page.click("#registerBtn");
  await page.locator("#status", {hasText:"等待管理员审核"}).waitFor();
  await page.goto(origin + memberPath);
  await signIn(page);
  await page.locator("#memberView").waitFor();
  assert.equal(await page.textContent("#account"),address);
  assert.equal(await page.textContent("#reviewStatus"),"等待审核");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length),0);
  await page.click("#refresh");
  await page.waitForFunction(() => !document.querySelector("#refresh").disabled);
  assert.equal(calls.filter(m => m === "personal_sign").length,2);
  assert.equal(requests.filter(p => p.endsWith("wallet-member")).length,2);
  await page.click("#logout");
  assert.ok(await page.isHidden("#memberView"));
  assert.equal(await page.textContent("#account"),"");
  assert.ok(await page.isDisabled("#login"));
  await signIn(page);
  await page.locator("#memberView").waitFor();
  await page.evaluate(() => window.changeAccount());
  assert.ok(await page.isHidden("#memberView"));
  assert.equal(await page.textContent("#reviewStatus"),"");
  assert.equal(await page.textContent("#account"),"");
});
