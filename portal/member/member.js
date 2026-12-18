(() => {
  "use strict";
  // Set public values only at build time on a reviewed host.
  const config = location.origin === "https://siduoprotocol.com" ? {"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","siteKey":"0x4AAAAAAGm24om0ixpgoVu7","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"} : null;
  if (!config?.siteKey || !config.publishableKey || !config.endpoint) return;
  const el = id => document.getElementById(id);
  const say = message => el("memberNotice").textContent = message;
  const login = el("login");
  const refresh = el("refresh");
  const issue = el("inviteIssue");
  const inviteStatus = msg => el("inviteNote").textContent = msg;
  let eligible=false;
  const pages=new Set(["account","assets","rewards","invites","benefits","messages","security"]);
  const assetButton=el("read-own-balance"),historyButton=el("read-invite-history"),announcementsButton=el("read-announcements"),rewardsButton=el("read-rewards");
  function showMemberPage(page){
    if(!pages.has(page))return;
    for(const button of document.querySelectorAll("[data-member-module]"))button.setAttribute("aria-pressed",String(button.dataset.memberModule===page));
    for(const panel of document.querySelectorAll("[data-member-section]"))panel.hidden=panel.dataset.memberSection!==page;
  }
  for(const button of document.querySelectorAll("[data-member-module]"))button.onclick=()=>{const page=button.dataset.memberModule;showMemberPage(page);if(page==="messages"&&eligible)announcementsButton.click();if(page==="rewards"&&eligible)rewardsButton.click();};
  el("member-benefits-invites").onclick=()=>{
    if(!session||!eligible)return;
    showMemberPage("invites");
    document.querySelector("[data-member-module=invites]")?.focus();
  };
  function clearOwnRead(){
    el("own-balance").textContent="尚未查询。";
    el("own-chain-link").removeAttribute("href");
    el("own-chain-link").hidden=true;
    el("invite-history").replaceChildren();
    el("member-announcements").replaceChildren();
    el("own-reward-history").replaceChildren();
    el("benefit-status").textContent="";
    el("own-security").textContent="";
  }
  async function readOwn(action,displayResult,area){
    if(!session||busy||(action!=="member_assets"&&!eligible))return;
    const id=version;busy=true;render();say("正在读取…");
    try{
      await check(id);
      if(Date.now()>=deadline)return expired();
      const result=await post("wallet-member",{action,session});
      await check(id);
      if(id!==version||Date.now()>=deadline)return expired();
      displayResult(result);
      say("已更新。");
    }catch(error){
      if(id!==version)return;
      if(error.message==="wallet")changed();
      else if(error.status===401)expired();
      else {area.textContent="暂时无法查询，请稍后再试。";say("未读到最新数据。");}
    }finally{if(id===version){busy=false;render();}}
  }
  rewardsButton.onclick=()=>readOwn("member_reward_history",result=>{
    const rows=result?.rewards,host=el("own-reward-history");
    if(!Array.isArray(rows)||rows.length>50)throw Error();
    const cards=rows.map(row=>{
      if(typeof row.amount_raw!=="string"||!/^[1-9][0-9]{0,25}$/.test(row.amount_raw)||
        !["prepared","confirmed"].includes(row.status)||!Number.isFinite(Date.parse(row.prepared_at)))throw Error();
      const raw=BigInt(row.amount_raw),base=10n**18n;
      if(raw>80000000n*base)throw Error();
      const fraction=(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
      const card=document.createElement("article"),amount=document.createElement("h3"),meta=document.createElement("p");
      amount.textContent=(raw/base).toLocaleString("zh-CN")+(fraction?"."+fraction:"")+" SO";
      if(row.status==="confirmed"){
        if(typeof row.tx_hash!=="string"||!/^0x[a-f0-9]{64}$/.test(row.tx_hash)||
          !Number.isFinite(Date.parse(row.confirmed_at)))throw Error();
        meta.textContent="发放凭证已核验 · "+date(row.confirmed_at);
        const link=document.createElement("a");
        link.href="https://bscscan.com/tx/"+row.tx_hash;link.target="_blank";link.rel="noopener noreferrer";link.textContent="查看 BscScan 交易";
        card.append(amount,meta,link);
      }else{
        if(row.tx_hash!==null||row.confirmed_at!==null)throw Error();
        meta.textContent="待核验，未确认发放 · "+date(row.prepared_at);card.append(amount,meta);
      }
      return card;
    });
    host.replaceChildren(...cards);
    if(!cards.length)host.textContent="暂无邀请奖励记录。";
  },el("own-reward-history"));
  announcementsButton.onclick=()=>readOwn("member_announcements",result=>{
    const rows=result?.announcements,host=el("member-announcements");
    if(!Array.isArray(rows)||rows.length>30)throw Error();
    const cards=rows.map(row=>{
      if(typeof row.title!=="string"||typeof row.content!=="string"||!Number.isFinite(Date.parse(row.published_at)))throw Error();
      const card=document.createElement("article"),h=document.createElement("h3"),p=document.createElement("p"),time=document.createElement("small");
      h.textContent=row.title;p.textContent=row.content;p.style.whiteSpace="pre-wrap";p.style.overflowWrap="anywhere";time.textContent=date(row.published_at);card.append(h,time,p);return card;
    });
    host.replaceChildren(...cards);if(!cards.length)host.textContent="暂无已发布公告。";
  },el("member-announcements"));
  assetButton.onclick=()=>readOwn("member_assets",result=>{
    const d=result?.balanceRaw,t=Date.parse(result?.checkedAt);
    if(result?.wallet!==address||typeof d!=="string"||!/^(0|[1-9][0-9]{0,77})$/.test(d)||!Number.isFinite(t))throw Error();
    const base=10n**18n,raw=BigInt(d),f=(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
    el("own-balance").textContent=(raw/base).toLocaleString("zh-CN")+(f?"."+f:"")+" SO · "+new Date(t).toLocaleString("zh-CN");
    const link=el("own-chain-link");
    link.href="https://bscscan.com/token/0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f?a="+encodeURIComponent(address);
    link.hidden=false;
  },el("own-balance"));
  historyButton.onclick=()=>readOwn("member_invite_history",result=>{
    const host=el("invite-history"),rows=result?.history;
    if(!Array.isArray(rows)||rows.length>50)throw Error();
    host.replaceChildren();
    const state={used:"已使用",active:"有效",expired:"已过期",revoked:"已撤销"},status={pending:"待审核",approved:"已通过",rejected:"未通过"};
    for(const row of rows){
     if(!Object.hasOwn(state,row.state)||!Number.isFinite(Date.parse(row.created_at)))throw Error();
     const p=document.createElement("p");p.textContent=date(row.created_at)+" · "+state[row.state]+(Object.hasOwn(status,row.application_status)?" · 申请"+status[row.application_status]:"");
     host.append(p);
    }
    if(!rows.length)host.textContent="暂无邀请记录。";
  },el("invite-history"));
  const fields = ["account", "reviewStatus", "submittedAt", "reviewedAt"];
  const names = {pending:"等待审核", approved:"已通过审核", rejected:"未通过审核", paid:"已标记发放"};
  const date = value => value ? new Date(value).toLocaleString("zh-CN", {hour12:false}) : "尚未审核";
  let provider, timer, session, address, deadline;
  let token = "", version = 0, busy = false;
  function render() {
    login.disabled = busy || !token || Boolean(session);
    refresh.disabled = busy || !session;
    issue.disabled = busy || !session || !eligible;
    el("memberInvite").hidden = !session || !eligible;
    el("invite-unavailable").hidden = !session || eligible;
    assetButton.disabled=busy||!session;
    historyButton.disabled=announcementsButton.disabled=rewardsButton.disabled=busy||!session||!eligible;
    if(session&&!eligible){
      el("member-announcements").textContent="通过会员审核后可查看官方公告。";
      el("own-reward-history").textContent="通过会员审核后可查看邀请奖励记录。";
    }
    el("member-benefits-granted").hidden = !session || !eligible;
    el("member-benefits-restricted").hidden = !session || eligible;
    const shop = el("memberShop");
    if (shop) shop.hidden = !session || !eligible;
    el("signIn").hidden = Boolean(session);
    el("memberView").hidden = !session;
  }
  function resetCaptcha() {
    token = "";
    try { window.turnstile?.reset(); } catch { /* not ready */ }
  }
  function clearInvite() {
    el("inviteLink").value = "";
    el("inviteLinkGroup").hidden = true;
    inviteStatus("");
  }
  function clear(message) {
    eligible = false;
    clearInvite();
    clearOwnRead();
    showMemberPage("account");
    version++;
    clearTimeout(timer);
    for (const event of ["accountsChanged", "chainChanged", "disconnect"]) {
      provider?.removeListener?.(event, changed);
    }
    provider = session = address = deadline = undefined;
    busy = false;
    for (const id of fields) el(id).textContent = "";
    render();
    resetCaptcha();
    render();
    say(message);
  }
  function changed() { clear("账户或网络已改变，请重新登录。"); }
  function expired() { clear("登录已过期，请重新登录。"); }
  el("logout").onclick = () => clear("已退出本页。");
  window.addEventListener("pagehide", () => clear("请重新登录。"));
  document.addEventListener("visibilitychange", () => {
    if (session && Date.now() >= deadline) expired();
  });
  async function post(route, body) {
    const response = await fetch(config.endpoint + "/functions/v1/" + route, {
      method: "POST", headers: { "Content-Type": "application/json", apikey: config.publishableKey },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(new Error(), { status: response.status, route });
    return response.json();
  }
  const legacyStatement = "Sign in to SIDUO to view your registration status. No transfers or token approvals.";
  const referralStatement = "Sign in to SIDUO to view your status and create personal invitation links during this session. No transfers or token approvals.";
  function validate(challenge, wallet) {
    const { message, nonce, expires_at: end } = challenge;
    const expiry = Date.parse(end);
    if (challenge.success !== true || challenge.wallet !== wallet || challenge.chainId !== 56 ||
        !/^[0-9a-f]{32}$/.test(nonce) || typeof message !== "string" ||
        !Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now()+360000 ||
        new Date(expiry).toISOString() !== end) return false;
    const signer = message.split("\n")[1];
    return signer?.toLowerCase() === wallet && message === [
      location.host + " wants you to sign in with your Ethereum account:", signer, "",
      legacyStatement, "",
      "URI: " + location.origin + "/portal/member/", "Version: 1", "Chain ID: 56", "Nonce: " + nonce,
      "Issued At: " + new Date(expiry - 300000).toISOString(), "Expiration Time: " + end,
    ].join("\n");
  }
  async function check(id) {
    if (id !== version) throw new Error();
    const wallet = provider;
    const [accounts, chain] = await Promise.all([
      wallet.request({ method:"eth_accounts" }), wallet.request({ method:"eth_chainId" }),
    ]);
    if (id !== version) throw new Error();
    if (wallet !== window.ethereum || accounts?.[0]?.toLowerCase() !== address || chain !== "0x38") {
      throw new Error("wallet");
    }
  }
  function display(data) {
    const record = data.registration;
    if (data.wallet !== address || !record || !Object.hasOwn(names, record.status) ||
        !Number.isFinite(data.expires_at) || data.expires_at <= Date.now()) throw new Error();
    eligible = record.status === "approved" || record.status === "paid";
    if (!eligible) clearInvite();
    el("account").textContent = address;
    el("reviewStatus").textContent = names[record.status];
    el("benefit-status").textContent="当前会员状态："+names[record.status];
    el("own-security").textContent="当前钱包已通过签名验证。账户状态："+names[record.status];
    el("submittedAt").textContent = date(record.created_at);
    el("reviewedAt").textContent = date(record.reviewed_at);
    say("我的注册申请");
  }
  async function update(signingIn) {
    if (busy || (signingIn ? session || !token : !session)) return;
    const id = version;
    busy = true;
    render();
    try {
      if (signingIn) {
        provider = window.ethereum;
        if (!provider?.request || !provider.on) return clear("请先安装或解锁兼容的浏览器钱包。");
        say("请确认连接申请注册时使用的钱包。");
        const accounts = await provider.request({ method:"eth_requestAccounts" });
        if (id !== version) return;
        address = accounts?.[0]?.toLowerCase();
        if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error("wallet");
        for (const event of ["accountsChanged", "chainChanged", "disconnect"]) provider.on(event,changed);
        await check(id);
        if (id !== version || !token) throw new Error();
        const challenge = await post("wallet-challenge", { wallet: address, chainId: 56,
          purpose:"member-login", turnstileToken:token });
        await check(id);
        if (id !== version || !validate(challenge,address)) throw new Error("message");
        say("请在钱包中核对并签署登录消息。");
        const hex = Array.from(new TextEncoder().encode(challenge.message.replace(legacyStatement,referralStatement)), b => b.toString(16).padStart(2,"0")).join("");
        const signature = await provider.request({ method:"personal_sign", params:["0x"+hex,address] });
        await check(id);
        if (id !== version || Date.now() >= Date.parse(challenge.expires_at)) throw new Error();
        const result = await post("wallet-member", { action:"login_with_referrals",wallet:address,chainId:56,nonce:challenge.nonce,signature });
        await check(id);
        if (id !== version || typeof result.session !== "string" || !result.session) throw new Error();
        display(result);
        session = result.session;
        token = "";
        deadline = Math.min(Date.now()+300000,result.expires_at);
        timer = setTimeout(expired,deadline-Date.now());
      } else {
        await check(id);
        if (id !== version || Date.now() >= deadline) throw new Error();
        const data = await post("wallet-member", { action:"status",session });
        await check(id);
        if (id === version) display(data);
      }
    } catch (error) {
      if (id !== version) return;
      if (error.code === 4001) clear("已取消钱包操作。");
      else if (error.message === "wallet") clear("请检查钱包账户并切换到 BNB Smart Chain。");
      else if (error.message === "message") clear("登录消息校验失败，已停止签名。");
      else if (error.status === 404 && error.route === "wallet-member") clear("该钱包暂无注册申请。");
      else if (error.status === 429) clear("请求过于频繁，请等待 30 秒后重试。");
      else if (error.status === 403) clear("人机验证失败，请重试。");
      else if (error.status === 401) clear("登录验证失效，请重新登录。");
      else clear("暂时无法查看申请，请稍后重新登录。");
    } finally {
      if (id === version) { busy = false; render(); }
    }
  }
  async function issueLink() {
    if (busy || !session || !eligible) return;
    const id = version;
    busy = true;
    render();
    try {
      await check(id);
      if (Date.now() >= deadline) return expired();
      const nonce = crypto.randomUUID().replaceAll("-","");
      inviteStatus("正在生成个人邀请链接…");
      const result = await post("wallet-member",{action:"referral_issue_in_session",session,nonce});
      await check(id);
      const expiry = Date.parse(result.expiresAt);
      if (!/^[a-f0-9]{64}$/.test(result.code ?? "") || !Number.isFinite(expiry) || expiry <= Date.now()) throw new Error();
      el("inviteLink").value = new URL("/register.html#invite="+result.code,location.origin).href;
      el("inviteLinkGroup").hidden = false;
      inviteStatus("有效期至 "+new Date(expiry).toLocaleString("zh-CN")+"，只可使用一次。退出前请复制，系统不会保存明文。");
    } catch (error) {
      if (id !== version) return;
      if (error.message === "wallet") changed();
      else if (error.code === 4001) inviteStatus("已取消签名。");
      else if (error.status === 409) inviteStatus("已有有效邀请链接，或请求已处理。请在链接使用或过期后再生成。");
      else if (error.status === 403) { eligible = false; clearInvite(); say("当前会员状态不能生成邀请链接。"); }
      else if (error.status === 401) expired();
      else inviteStatus("暂时不能确认生成结果。请稍后再试；如已生成，原链接仍在有效期内。");
    } finally {
      if (id === version) { busy = false; render(); }
    }
  }
  issue.onclick = issueLink;
  el("inviteCopy").onclick = async () => {
    const id=version, value=el("inviteLink").value;
    if (!session || !eligible || !value || Date.now() >= deadline) return;
    try { await navigator.clipboard.writeText(value); if (id===version) inviteStatus("已复制。请只发给指定申请人。"); }
    catch { if (id===version) { el("inviteLink").select(); inviteStatus("请手动复制选中的链接。"); } }
  };
  el("reviewLock").hidden = true;
  el("memberAccess").hidden = false;
  login.onclick = () => update(true);
  refresh.onclick = () => update(false);
  const widget = el("captcha");
  widget.className = "cf-turnstile";
  window.memberVerified = value => { token = value || ""; render(); };
  window.memberExpired = () => { token = ""; render(); };
  Object.assign(widget.dataset, { sitekey:config.siteKey, callback:"memberVerified",
    expiredCallback:"memberExpired", errorCallback:"memberExpired", size:"flexible" });
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  script.onerror = () => say("暂时无法加载人机验证，请刷新页面。");
  document.head.append(script);
  render();
})();
