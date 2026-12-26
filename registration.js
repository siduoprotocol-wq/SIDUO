(() => {
  "use strict";
  // Review builds are closed. Only a reviewed build may supply public settings.
  // No runtime override via URL parameters, storage or wallet injection.
  const config = location.origin === 'https://siduoprotocol.com' ? {"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","siteKey":"0x4AAAAAAGm24om0ixpgoVu7","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"} : null;
  // A random first-party marker for signup reward eligibility only. No device fingerprint,
  // wallet recovery phrase or private key; no cross-origin sharing. Storage failure keeps registration available.
  function registrationEnvironment() {
    const key="siduo.signup.environment.v1";
    try {
      let v=localStorage.getItem(key);
      if (!/^[a-f0-9]{32}$/.test(v||"")) {
        v=Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,"0")).join("");
        localStorage.setItem(key,v);
      }
      const stored=localStorage.getItem(key);
      return /^[a-f0-9]{32}$/.test(stored||"")?stored:null;
    } catch { return null; }
  }
  const byId = id => document.getElementById(id);
  const connect = byId("connectBtn");
  const submit = byId("registerBtn");
  const invite = byId("inviteCode");
  // Preserve the shareable fixed-link fragment until wallet connection. In-app
  // browsers hand their current URL to Safari; stripping it earlier loses the invite.
  // No local storage or external wallet redirect contains the raw code.
  const reference = /^#invite=([a-f0-9]{64})$/.exec(location.hash);
  const linked=!!reference||new URL(location.href).searchParams.has("handoff");
  invite.readOnly=true;
  if (reference && config?.endpoint && config.siteKey && config.publishableKey) {
    invite.value = reference[1];
  }
  const status = byId("status");
  const language = byId("langBtn");
  const widget = byId("turnstileWidget");
  let lang = "zh";

  function label(el, zh, en) {
    el.dataset.zh = zh;
    el.dataset.en = en;
    el.textContent = el.dataset[lang];
  }
  const say = (zh, en) => label(status, zh, en);
  language.addEventListener("click", () => {
    lang = lang === "zh" ? "en" : "zh";
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-en]").forEach(el => el.textContent = el.dataset[lang]);
    language.textContent = lang === "zh" ? "English" : "中文";
    invite.placeholder = lang === "zh" ? "通过邀请链接自动填入" : "Automatically filled from your invitation link";
  });
  invite.placeholder="通过邀请链接自动填入";
  if (!config || !config.endpoint || !config.siteKey || !config.publishableKey) return;

  let provider;
  let wallet = "";
  let token = "";
  let busy = false;
  let connecting = false;
  let revision = 0;
  const submitted = new Set();
  const wallets = window.SIDUOWalletPicker?.create(byId("walletPicker"), () => {
    if (!provider && !wallet && !connecting) return;
    unwatch();
    invalidate();
  });
  function render() {
    const done = submitted.has(wallet);
    const validInvite = linked && /^[a-f0-9]{64}$/.test(invite.value);
    connect.disabled = busy || connecting || (!linked || !/^[a-f0-9]{64}$/.test(invite.value));
    invite.disabled = busy || connecting || done;
    submit.disabled = busy || connecting || done || !wallet || !token || !validInvite;
    byId("wallet").value = wallet;
    byId("walletInfo").textContent = wallet;
    if (done) label(submit, "已提交注册申请", "Registration Submitted");
    else label(submit, "签名并提交注册", "Register and Sign");
  }
  function resetVerification() {
    token = "";
    try { window.turnstile?.reset(); } catch { /* widget may still be loading */ }
  }
  function invalidate() {
    revision++;
    wallet = "";
    // The invitation is independent of wallet identity. Keep it on reconnect.
    resetVerification();
    render();
    say("钱包账户或网络已改变，请重新连接。", "Wallet account or network changed. Reconnect to continue.");
  }
  function onAccountsChanged(accounts) {
    if (wallet && accounts?.[0]?.toLowerCase() !== wallet) invalidate();
  }
  function onChainChanged(chain) {
    if (wallet && chain !== "0x38") invalidate();
  }
  function unwatch() {
    provider?.removeListener?.("accountsChanged", onAccountsChanged);
    provider?.removeListener?.("chainChanged", onChainChanged);
    provider?.removeListener?.("disconnect", invalidate);
    provider = undefined;
  }
  function watch(next) {
    if (provider === next) return;
    unwatch();
    provider = next;
    provider.on?.("accountsChanged", onAccountsChanged);
    provider.on?.("chainChanged", onChainChanged);
    provider.on?.("disconnect", invalidate);
  }
  connect.addEventListener("click", async () => {
    if (busy || connecting || (!linked || !/^[a-f0-9]{64}$/.test(invite.value))) return;
    const selected = wallets?.current();
    if (!selected?.request) {
      if (wallets?.hasChoices()) say("请先选择浏览器钱包。", "Select a browser wallet first.");
      else say("没有检测到兼容浏览器钱包，请先安装或解锁。", "Install or unlock a compatible browser wallet.");
      return;
    }
    connecting = true;
    if (wallet) invalidate();
    const start = revision;
    render();
    try {
      watch(selected);
      if (await selected.request({ method: "eth_chainId" }) !== "0x38") {
        await selected.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] });
      }
      if (revision !== start || selected !== wallets.current()) return;
      const addresses = await selected.request({ method: "eth_requestAccounts" });
      const chain = await selected.request({ method: "eth_chainId" });
      if (revision !== start || selected !== wallets.current() || chain !== "0x38" ||
          !/^0x[0-9a-f]{40}$/i.test(addresses?.[0] ?? "")) throw new Error();
      wallet = addresses[0].toLowerCase();
      const entry=new URL(location.href);
      if(reference && entry.hash==="#invite="+reference[1]) entry.hash="";
      if(entry.searchParams.has("handoff")) entry.searchParams.delete("handoff");
      history.replaceState(history.state,"",entry.pathname+entry.search+entry.hash);
      mountVerification();
      if (submitted.has(wallet)) say("这个钱包已经提交过注册申请。", "This wallet has already registered.");
      else say("钱包已连接，邀请码已自动带入，请完成人机验证。","Connected. Your invitation is filled in; complete verification.");
    } catch {
      if (revision !== start) return;
      wallet = "";
      say("未连接钱包，请确认账户和 BNB Smart Chain 网络。", "Check the account and BNB Smart Chain network, then reconnect.");
    } finally {
      connecting = false;
      render();
    }
  });

  async function post(endpoint, payload) {
    const res = await fetch(config.endpoint + "/functions/v1/" + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.publishableKey },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw Object.assign(new Error(), { status: res.status, endpoint });
    return await res.json();
  }

  // Only sign the expected plain-text message for this page, chain and account.
  function validate(challenge, address) {
    const { nonce, message, expires_at: expires } = challenge;
    const expiry = Date.parse(expires);
    if (challenge.success !== true || challenge.wallet !== address || challenge.chainId !== 56 ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nonce) ||
        !Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now() + 360000 ||
        new Date(expiry).toISOString() !== expires) return false;
    return message === [
      "SIDUO (SO) Wallet Registration", "",
      "Domain: " + location.host, "Wallet: " + address, "Network: BNB Smart Chain", "Chain ID: 56",
      "Nonce: " + nonce, "Issued At: " + new Date(expiry - 300000).toISOString(),
      "Expiration Time: " + expires, "",
      "Purpose: Verify wallet ownership for SIDUO registration.",
      "This signature does not authorize token transfers.",
      "This signature does not grant permission to spend tokens.",
    ].join("\n");
  }

  submit.addEventListener("click", async () => {
    if (busy || connecting || !wallet || !token || submitted.has(wallet)) return;
    const code = invite.value.trim();
    if (!linked || !/^[a-f0-9]{64}$/.test(code)) {
      say("请打开有效的原邀请链接。","Open a valid original invitation link.");
      invite.focus();
      return;
    }
    const start = revision;
    const address = wallet;
    const selected = provider;
    const proof = token;
    const unchanged = () => revision === start && address === wallet && wallets?.current() === selected;
    async function checkWallet() {
      if (!unchanged()) throw new Error();
      const [accounts, chain] = await Promise.all([
        selected.request({ method: "eth_accounts" }), selected.request({ method: "eth_chainId" }),
      ]);
      if (!unchanged() || accounts?.[0]?.toLowerCase() !== address || chain !== "0x38") {
        if (revision === start) invalidate();
        throw new Error();
      }
    }
    busy = true;
    render();
    try {
      await checkWallet();
      if (proof !== token) throw new Error();
      say("正在申请签名验证消息……", "Requesting wallet challenge…");
      const challenge = await post("wallet-challenge", { wallet: address, chainId: 56, turnstileToken: proof });
      await checkWallet();
      if (!validate(challenge, address)) {
        say("签名消息校验失败，已停止注册。", "The challenge did not match. Registration stopped.");
        return;
      }
      say("请在钱包中核对并签署注册消息。", "Review the registration message in your wallet.");
      const hex = Array.from(new TextEncoder().encode(challenge.message), b => b.toString(16).padStart(2, "0")).join("");
      const signature = await selected.request({ method: "personal_sign", params: ["0x" + hex, address] });
      await checkWallet();
      if (Date.parse(challenge.expires_at) <= Date.now()) {
        say("签名已过期，请重新验证。", "The challenge expired. Verify again.");
        return;
      }
      say("正在提交注册申请……", "Submitting registration…");
      const result = await post("wallet-register", {
        wallet_address: address, chain_id: 56, nonce: challenge.nonce, signature, invite_code: code,
        registration_environment: registrationEnvironment(),
      });
      if (result.success !== true || result.registration?.wallet_address !== address ||
          result.registration.status !== "pending" || !result.registration.id) throw new Error();
      submitted.add(address);
      if (unchanged()) {
        invite.value = "";
        say("注册申请已提交，等待管理员审核。审核通过且符合活动条件后，注册及邀请奖励分别记入对应会员的消费奖励额度，不是链上 SO 发放。", "Registration submitted for review. Once approved and eligible under the campaign rules, registration and referral rewards are recorded separately as consumption credits for the respective members, not transferred as on-chain SO.");
      }
    } catch (error) {
      if (revision !== start) return;
      if (!unchanged()) return invalidate();
      if (error.code === 4001) say("已取消签名，可重新验证后再试。", "Signature cancelled. Verify again to retry.");
      else if (error.status === 409 && error.endpoint === "wallet-register") {
        submitted.add(address);
        invite.value = "";
        say("这个钱包已经提交过注册申请。", "This wallet has already registered.");
      } else if (error.status === 403 && error.endpoint === "wallet-register") {
        say("邀请码无效、已过期、停用或已用完。", "Invitation code invalid, expired, inactive or used up.");
      } else if (error.status === 403 && error.endpoint === "wallet-challenge") {
        say("人机验证失败，请重新验证。", "Verification failed. Please verify again.");
      } else if (error.status === 429) {
        say("申请过于频繁，请等待 30 秒后再试。", "Wait 30 seconds before retrying.");
      } else say("未能确认注册结果，请稍后重新验证。", "Could not confirm registration. Verify again later.");
    } finally {
      if (revision === start) resetVerification();
      busy = false;
      render();
    }
  });

  window.onTurnstileSuccess = value => { token = value || ""; render(); };
  window.onTurnstileExpired = () => {
    token = "";
    render();
    if (!busy && !submitted.has(wallet)) say("请重新完成人机验证。", "Please verify again.");
  };
  let verificationMounted=false;
  function mountVerification() {
    if(verificationMounted)return;
    verificationMounted=true;
  widget.dataset.sitekey = config.siteKey;
  widget.dataset.callback = "onTurnstileSuccess";
  widget.dataset.expiredCallback = "onTurnstileExpired";
  widget.dataset.errorCallback = "onTurnstileExpired";
  widget.classList.add("cf-turnstile");
  widget.hidden = false;
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  script.onerror = window.onTurnstileExpired;
  document.head.append(script);
  }
  invite.addEventListener("input",render);
  if(linked) say("请连接钱包并完成人机验证。", "Connect your wallet and complete verification.");
  else say("请通过邀请人分享的链接进入注册，邀请码将自动填入。","Open the invitation link shared with you. The code will fill automatically.");
  render();
})();

