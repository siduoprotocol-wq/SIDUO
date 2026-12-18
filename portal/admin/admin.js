(() => {
  "use strict";
  const config = location.origin === "https://siduoprotocol.com" ? {"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","siteKey":"0x4AAAAAAGm24om0ixpgoVu7","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"} : null;
  if (!config?.endpoint || !config.publishableKey) return;
  const el = id => document.getElementById(id);
  const list = el("queue"), dialog = el("confirm"), load = el("load");
  const say = text => el("notice").textContent = text;
  const issue = el("issue"), inviteResult = el("invite-result");
  const ledger = el("invite-ledger"), inviteList = el("invite-list");
  const members = el("members"), memberList = el("member-list"), memberWallet = el("member-wallet");
  const walletPattern = /^0x[a-f0-9]{40}$/;
  el("member-search").onsubmit = event => {
    event.preventDefault();
    const wallet = memberWallet.value.trim().toLowerCase();
    if (wallet && !walletPattern.test(wallet)) return say("请输入完整的钱包地址。");
    run("member_directory", wallet ? {wallet_address:wallet} : null);
  };
  const permissions=el("permissions"),statsButton=el("stats-load"),auditButton=el("audit-load");
  const moduleInfo={
    users:["用户管理","查看会员申请、审核并查找已通过会员。"], wallets:["钱包管理","按会员钱包查 SO 余额。这里只读，不保管资产，也不转账。"],
    invites:["邀请关系管理","查看邀请码台账，或在会员详情核对邀请人。"],
    "reward-review":["奖励审核","查看有效邀请的待发奖励与当前状态。"],
    "reward-records":["奖励发放记录","已确认的记录会显示链上交易编号。"],
    stats:["数据统计","统计正式登记在 BNB Smart Chain 名下的会员申请，不把审核状态当作奖励发放。"],
    announcements:["系统公告","仅超级管理员可保存草稿、发布或撤下。发布后，已通过审核的会员可在消息中心查看。"],
    permissions:["管理员权限","查看当前角色；超管可查管理员名单，此版不改权限。"],
    audit:["操作日志","仅超级管理员可查看最近 50 条关键后台操作。"]
  };
  function showModule(module){
    if(!Object.hasOwn(moduleInfo,module))return;
    const [title,content]=moduleInfo[module];
    el("console-heading").textContent=title;el("console-intro").textContent=content;
    for(const button of document.querySelectorAll("#console-nav [data-module]"))button.setAttribute("aria-pressed",String(button.dataset.module===module));
    for(const panel of document.querySelectorAll("[data-areas]"))panel.hidden=!panel.dataset.areas.split(" ").includes(module);
  }
  for(const button of document.querySelectorAll("#console-nav [data-module]"))button.onclick=()=>showModule(button.dataset.module);
  function clearConsole(){clearRewardLedger();resetAnnouncementEditor();el("announcement-list").replaceChildren();el("announcement-tools").hidden=true;announcementRows=[];el("stats-view").replaceChildren();el("audit-view").replaceChildren();}
  let announcementRows=[], editingAnnouncement=null;
  let rewardNext=null;
  function clearRewardLedger(){
    rewardNext=null;
    el("reward-ledger-list").replaceChildren();
    el("reward-ledger-load").hidden=el("reward-ledger-next").hidden=true;
    el("reward-ledger-note").textContent="登录后可查看已开放的邀请奖励台账。";
  }
  function showRewardLedger(value){
    if(!Array.isArray(value?.rows)||value.rows.length>50)throw Error();
    const labels={pending:"待发",prepared:"已备好，待到账",blocked:"暂缓",confirmed:"已确认到账"};
    const rows=[];
    for(const r of value.rows){
      if(!Object.hasOwn(labels,r?.state)||!/^0x[a-f0-9]{40}$/i.test(r.recipient_wallet??""))throw Error();
      const amount=r.amount_raw;
      if(amount!==null&&(typeof amount!=="string"||!/^\d{1,78}$/.test(amount)))throw Error();
      const raw=amount===null?null:BigInt(amount),base=10n**18n,f=raw===null?"":(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
      const item=document.createElement("article"), label=document.createElement("strong"), detail=document.createElement("p");
      label.textContent=labels[r.state];
      detail.textContent=r.recipient_wallet+(raw===null?"":(" · "+(raw/base).toString()+(f?"."+f:"")+" SO"));
      item.append(label,detail);
      if(r.state==="confirmed"&&/^0x[a-f0-9]{64}$/i.test(r.tx_hash??"")){
        const receipt=document.createElement("p");receipt.textContent="交易编号："+r.tx_hash;item.append(receipt);
      }
      rows.push(item);
    }
    el("reward-ledger-list").replaceChildren(...rows);
    rewardNext=value.next??null;
    el("reward-ledger-next").hidden=!rewardNext;
    el("reward-ledger-note").textContent=rows.length?"已加载邀请奖励台账。":"暂无邀请奖励记录。";
  }
  el("reward-ledger-load").onclick=()=>run("reward_ledger_read",{reward_page:{limit:20}});
  el("reward-ledger-next").onclick=()=>{if(rewardNext)run("reward_ledger_read",{reward_page:{limit:20,...rewardNext}});};
  function resetAnnouncementEditor(){
    editingAnnouncement=null;el("announcement-form").reset();el("announcement-editor").textContent="新建公告草稿";
  }
  el("announcement-load").onclick=()=>run("announcement_list");
  el("announcement-new").onclick=resetAnnouncementEditor;
  el("announcement-form").onsubmit=event=>{
    event.preventDefault();
    const title=el("announcement-title").value.trim(),content=el("announcement-content").value.trim();
    if(!title||!content)return say("请填写标题和正文。");
    run("announcement_save",{announcement:{id:editingAnnouncement?.id??null,revision:editingAnnouncement?.revision??null,title,content}});
  };
  function showAnnouncements(rows){
    if(!Array.isArray(rows)||rows.length>50)throw Error();
    const states={draft:"草稿",published:"已发布",archived:"已撤下"};
    const cards=rows.map(item=>{
      if(!/^[0-9a-f-]{36}$/.test(item.id)||!Object.hasOwn(states,item.state)||!Number.isSafeInteger(item.revision)||
         typeof item.title!=="string"||typeof item.content!=="string"||!Number.isFinite(Date.parse(item.updated_at)))throw Error();
      const card=document.createElement("article"),h=document.createElement("h3"),p=document.createElement("p"),m=document.createElement("small");
      h.textContent=item.title;m.textContent=states[item.state]+" · "+new Date(item.updated_at).toLocaleString("zh-CN");p.textContent=item.content;p.style.whiteSpace="pre-wrap";card.append(h,m,p);
      const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=()=>{if(!busy)fn();};card.append(b);};
      const change=(action,prompt)=>{if(window.confirm(prompt+"《"+item.title+"》？"))run(action,{announcement:{id:item.id,revision:item.revision}});};
      if(item.state==="draft"){
        button("编辑草稿",()=>{
          editingAnnouncement=item;el("announcement-editor").textContent="编辑公告草稿";el("announcement-title").value=item.title;el("announcement-content").value=item.content;el("announcement-title").focus();
        });
        button("发布给会员",()=>change("announcement_publish","确认向已通过审核的会员发布"));
      }
      if(item.state!=="archived")button(item.state==="draft"?"归档草稿":"撤下公告",()=>change("announcement_archive","确认归档或撤下"));
      return card;
    });
    announcementRows=rows;
    const host=el("announcement-list");host.replaceChildren(...cards);
    if(!cards.length)host.textContent="暂无公告。";
    el("announcement-tools").hidden=false;
  }
  function showStats(data){
    const fields=[["requests","累计申请"],["pending","待审核"],["approved","已通过"],["rejected","未通过"]];
    if(fields.some(([k])=>!Number.isSafeInteger(data?.counts?.[k])||data.counts[k]<0)||!Number.isFinite(Date.parse(data.checked_at)))throw Error();
    const dl=document.createElement("dl");
    for(const [k,label] of fields){
      const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=String(data.counts[k]);dl.append(dt,dd);
    }
    el("stats-view").replaceChildren(dl);say("统计时间："+new Date(data.checked_at).toLocaleString("zh-CN"));
  }
  function showAudit(data){
    if(!Array.isArray(data?.events)||data.events.length>50)throw Error();
    const names={member_queue:"查看待审核",member_approve:"通过会员申请",member_reject:"拒绝会员申请",member_directory:"查看会员详情",member_invite_issue:"生成邀请码",member_invite_list:"查看邀请码台账",member_invite_revoke:"撤销邀请码",admin_permissions_enable_admin:"启用普通管理员",admin_permissions_disable_admin:"停用普通管理员",member_announcement_save:"保存公告草稿",member_announcement_publish:"发布会员公告",member_announcement_archive:"归档或撤下会员公告",referral_reward_confirm_verified_receipt:"核验邀请奖励凭证"};
    const host=el("audit-view");host.replaceChildren();
    for(const row of data.events){
      if(!Object.hasOwn(names,row.action)||!/^0x[a-f0-9]{40}$/.test(row.admin_wallet)||!Number.isFinite(Date.parse(row.created_at)))throw Error();
      const article=document.createElement("article"),title=document.createElement("strong"),meta=document.createElement("small");
      title.textContent=names[row.action];meta.textContent=new Date(row.created_at).toLocaleString("zh-CN");
      const wallet=document.createElement("code");wallet.textContent=row.admin_wallet;article.append(title,meta,wallet);host.append(article);
    }
    say(data.events.length?"已加载最近后台操作。":"暂无关键后台操作。");
  }
  function clearPermissions(){
    el("permission-view").hidden=true;
    el("permission-role").textContent="";
    el("permission-wallets").replaceChildren();
    el("permission-history").replaceChildren();
  }
  function showPermissions(data){
    clearPermissions();
    if(!["admin","super_admin"].includes(data?.role))throw Error();
    list.replaceChildren();inviteList.replaceChildren();memberList.replaceChildren();
    el("permission-role").textContent=data.role==="super_admin"?"当前身份：超级管理员 · 此面板只读":"当前身份：普通管理员 · 只能查看自己的角色";
    function paragraph(tag,value){const element=document.createElement(tag);element.textContent=value;return element;}
    if(data.role==="super_admin"){
      if(!Array.isArray(data.wallets)||data.wallets.length>100||!Array.isArray(data.history)||data.history.length>50)throw Error();
      const ws=el("permission-wallets"),history=el("permission-history");
      ws.append(paragraph("h3","管理员钱包"));
      for(const row of data.wallets){
        if(!/^0x[0-9a-fA-F]{40}$/.test(row.wallet_address)||!["admin","super_admin"].includes(row.role)||typeof row.is_active!=="boolean")throw Error();
        const article=document.createElement("article");
        article.append(paragraph("strong",(row.role==="super_admin"?"超级管理员":"普通管理员")+" · "+(row.is_active?"启用":"停用")),paragraph("code",row.wallet_address));
        ws.append(article);
      }
      history.append(paragraph("h3","权限变更记录"));
      if(!data.history.length)history.append(paragraph("p","暂无通过本功能记录的变更。"));
      for(const row of data.history){
        const action={admin_permissions_enable_admin:"启用",admin_permissions_disable_admin:"停用"}[row.action];
        if(!action||!/^0x[a-f0-9]{40}$/.test(row.target)||!/^0x[a-f0-9]{40}$/.test(row.admin_wallet)||!Number.isFinite(Date.parse(row.created_at)))throw Error();
        const article=document.createElement("article");
        article.append(paragraph("strong",action+"普通管理员："+new Date(row.created_at).toLocaleString("zh-CN")),
          paragraph("code","操作钱包："+row.admin_wallet),paragraph("code","目标钱包："+row.target));
        history.append(article);
      }
    }
    el("permission-view").hidden=false;
    say("已读取当前管理员权限。");
  }
  function showMembers(rows,receiptVerification) {
    if (!Array.isArray(rows) || rows.length > 50) throw new Error();
    const fragment = document.createDocumentFragment();
    for (const row of rows) {
      if (!walletPattern.test(row.wallet_address) || row.chain_id !== 56 || !["approved","paid"].includes(row.status)) throw new Error();
      const date = v => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString("zh-CN") : "未记录";
      const article = document.createElement("article"), details = document.createElement("details");
      const label = document.createElement("summary"), wallet = document.createElement("code"), list = document.createElement("dl");
      wallet.textContent = row.wallet_address;
      label.append(wallet);
      for (const [key,value] of [["钱包地址",row.wallet_address],["网络","BNB Smart Chain"],["审核状态","已通过"],["邀请人钱包",walletPattern.test(row.inviter_wallet ?? "") ? row.inviter_wallet : "未记录会员邀请"],["申请时间",date(row.created_at)],["审核时间",date(row.reviewed_at)]]) {
        const dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = key; dd.textContent = value;
        list.append(dt,dd);
      }
      const balanceTitle=document.createElement("dt"), balance=document.createElement("dd"), readBalance=document.createElement("button");
      balanceTitle.textContent="SO 链上余额";
      balance.textContent="未查询";
      balance.setAttribute("aria-live","polite");
      readBalance.type="button";
      readBalance.textContent="查询 SO 余额";
      readBalance.onclick=async()=>{
        if(busy)return;
        readBalance.disabled=true;balance.textContent="正在查询…";
        try{await run("member_so_balance",{wallet_address:row.wallet_address},balance);}
        finally{readBalance.disabled=false;}
      };
      list.append(balanceTitle,balance);
      details.append(label,list,readBalance);
      if(receiptVerification===true&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/.test(row.id??"")){
        const form=document.createElement("form"),help=document.createElement("p"),caption=document.createElement("label"),
          field=document.createElement("input"),submit=document.createElement("button"),status=document.createElement("p");
        help.textContent="仅核验已发生的邀请奖励交易，不会发起转账。记录须先由后台建立。";
        caption.textContent="奖励交易哈希 ";field.type="text";field.maxLength=66;field.required=true;field.autocomplete="off";field.spellcheck=false;field.size=30;
        submit.textContent="核验奖励凭证";submit.type="submit";status.setAttribute("aria-live","polite");
        caption.append(field);form.append(help,caption,submit,status);
        form.onsubmit=async event=>{
          event.preventDefault();
          if(busy)return;
          const txHash=field.value.trim().toLowerCase();
          if(!/^0x[a-f0-9]{64}$/.test(txHash)){status.textContent="请输入完整的 BNB Smart Chain 交易哈希。";return;}
          if(!adminSession||adminSession.expiresAt<=Date.now()){status.textContent="请先重新签名查询会员详情。";return;}
          submit.disabled=true;status.textContent="正在核验链上凭证…";
          try{await run("reward_receipt_verify",{reward_receipt:{inviteeId:row.id,txHash}},status);}
          finally{submit.disabled=false;}
        };
        details.append(form);
      }
      article.append(details); fragment.append(article);
    }
    list.replaceChildren();
    inviteList.replaceChildren();
    memberList.replaceChildren(fragment);
    say(rows.length ? "已显示 "+rows.length+" 位会员，点开钱包地址查看详情。" : "没有找到符合条件的已通过会员。");
  }
  function hideInvite() {
    inviteResult.hidden = true;
    el("invite-code").textContent = "";
    el("invite-expiry").textContent = "";
  }
  el("invite-hide").onclick = hideInvite;
  let owner, provider, busy = false, epoch = 0, timer, adminSession;
  function sessionLabels(active) {
    el("admin-session").textContent = active ? "已登录。本页操作无需再次签名；退出、切换钱包或会话过期后需要重新登录。" : "首次操作需签名登录，之后无需反复签名。";
    for (const [button,signed,plain] of [
      [load,"签名查看待审核申请","查看待审核申请"],
      [issue,"签名生成邀请码","生成邀请码"],
      [ledger,"签名查看邀请码台账","查看邀请码台账"],
      [members,"签名查看会员详情","查看会员详情"],
    ]) button.textContent = active ? plain : signed;
  }
  function clear(message) {
    epoch++;
    clearTimeout(timer);
    for (const name of ["accountsChanged","chainChanged","disconnect"]) provider?.removeListener?.(name,changed);
    provider = owner = adminSession = undefined;
    clearConsole();
    clearPermissions();
    sessionLabels(false);
    hideInvite();
    inviteList.replaceChildren();
    list.replaceChildren();
    memberList.replaceChildren();
    memberWallet.value = "";
    dialog.close();
    el("sign").onclick = null;
    el("identity").textContent = "";
    el("exit").hidden = true;
    busy = statsButton.disabled = auditButton.disabled = permissions.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
    say(message);
  }
  function changed() { clear("钱包账户或网络已变更，请重新验证。"); }
  el("exit").onclick = () => clear("已清空审核列表。");
  window.addEventListener("pagehide", changed);
  el("cancel").onclick = () => dialog.close();
  dialog.onclose = () => {
    el("identity").textContent = "";
    el("sign").onclick = null;
  };
  function show(rows) {
    memberList.replaceChildren();
    inviteList.replaceChildren();
    list.replaceChildren();
    for (const row of rows) {
      const article = document.createElement("article");
      const date = document.createElement("small");
      date.textContent = "申请时间　" + new Date(row.created_at).toLocaleString("zh-CN");
      const wallet = document.createElement("code");
      wallet.textContent = row.wallet_address;
      const controls = document.createElement("div");
      controls.className = "row";
      for (const [action,label] of [["reject","拒绝"],["approve","通过"]]) {
        const button = document.createElement("button");
        button.textContent = label;
        if (action === "approve") button.className = "primary";
        button.onclick = () => {
          if (busy) return;
          el("question").textContent = "确认" + label + "这份申请？";
          el("identity").textContent = row.wallet_address + " / " + row.id;
          el("sign").onclick = () => { dialog.close(); run(action,row,article); };
          dialog.showModal();
        };
        controls.append(button);
      }
      article.append(date,wallet,controls);
      list.append(article);
    }
    say(rows.length ? "已加载 " + rows.length + " 份待审核申请，每次最多显示 50 份。" : "暂无可审核申请。");
  }
  function showLedger(rows) {
    memberList.replaceChildren();
    list.replaceChildren();
    inviteList.replaceChildren();
    const states={unused:"未用",used:"已用",expired:"已过期",revoked:"已撤销"};
    for (const row of rows) {
      if (!/^[a-f0-9-]{36}$/.test(row.id) || !Object.hasOwn(states,row.state)) throw new Error();
      const article=document.createElement("article"), title=document.createElement("strong"), date=document.createElement("p");
      title.textContent=states[row.state]+" · 编号 "+row.id.slice(-8);
      date.textContent="创建："+new Date(row.created_at).toLocaleString("zh-CN")+" · 到期："+(row.expires_at?new Date(row.expires_at).toLocaleString("zh-CN"):"未设");
      article.append(title,date);
      if (row.revocable===true) {
        const button=document.createElement("button");
        button.textContent="撤销未用码";
        button.onclick=()=>{
          if (busy) return;
          el("question").textContent="撤销这枚未使用的邀请码？";
          el("identity").textContent=row.id;
          el("sign").onclick=()=>{dialog.close();run("invite_revoke",row,article);};
          dialog.showModal();
        };
        article.append(button);
      }
      inviteList.append(article);
    }
    say(rows.length?"已显示最新 "+rows.length+" 枚邀请码，不显示邀请码内容。":"暂无邀请码。");
  }
  async function run(action, row, article) {
    if (busy) return;
    const current = epoch;
    const check = async () => {
      if (current !== epoch) throw new Error();
      const [addresses,chain] = await Promise.all([provider.request({method:"eth_accounts"}),provider.request({method:"eth_chainId"})]);
      if (current !== epoch || provider !== window.ethereum || addresses?.[0]?.toLowerCase() !== owner || chain !== "0x38") throw new Error("wallet");
    };
    busy = statsButton.disabled = auditButton.disabled = permissions.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = true;
    if (action === "invite_issue_3h") hideInvite();
    if (action !== "admin_permissions") clearPermissions();
    try {
      if (!owner) {
        provider = window.ethereum;
        if (!provider?.request || !provider.on) throw new Error("wallet");
        const accounts = await provider.request({method:"eth_requestAccounts"});
        if (current !== epoch) return;
        owner = accounts?.[0]?.toLowerCase();
        if (!/^0x[a-f0-9]{40}$/.test(owner)) throw new Error("wallet");
        for (const name of ["accountsChanged","chainChanged","disconnect"]) provider.on(name,changed);
      }
      await check();
      if (current !== epoch) return;
      const id = row?.id ?? null, applicant = row?.wallet_address ?? null;
      const announcementAction=action.startsWith("announcement_");
      const isLedger=action==="invite_list" || action==="invite_revoke";
      if (action==="invite_revoke" && !/^[0-9a-f-]{36}$/.test(id)) throw new Error();
      if (action === "member_so_balance" && (id !== null || !walletPattern.test(applicant ?? ""))) throw new Error();
      if (action === "member_directory" && (id !== null || (applicant !== null && !walletPattern.test(applicant)))) throw new Error();
      if (!isLedger && !announcementAction && !["reward_receipt_verify","reward_ledger_read","admin_permissions","admin_stats","admin_audit"].includes(action) && action !== "member_so_balance" && action !== "member_directory" && action !== "queue" && action !== "invite_issue_3h" && (!/^[0-9a-f-]{36}$/.test(id) || !/^0x[a-f0-9]{40}$/.test(applicant))) throw new Error();
      let credentials;
      if (adminSession?.expiresAt > Date.now()) credentials = {session:adminSession.token,operation_nonce:crypto.randomUUID().replaceAll("-","")};
      else {
      if(announcementAction&&action!=="announcement_list"){say("请先点「查看公告」登录，再进行操作。");return;}
      if(action==="reward_receipt_verify"||action==="reward_ledger_read"){say("请先登录管理员后台。");return;}
      if(action==="member_so_balance"){clear("请重新签名登录，再查询余额。");return;}
      const nonce = crypto.randomUUID().replaceAll("-",""), issued = new Date().toISOString();
      const message = [
        "SIDUO Member Review", "Site: "+location.origin, "Service: "+new URL(config.endpoint).origin,
        "Chain ID: 56", "Admin: "+owner, "Action: "+action,
        "Application: "+((isLedger ? null : id) ?? "-"), "Applicant: "+(applicant ?? "-"),
        ...(isLedger ? ["Invite ID: "+(id ?? "-")] : []),
        ...(action === "invite_issue_3h" ? ["Invite: one use, valid for 180 minutes"] : []),
        "Starts an SIDUO member-admin session for applications, member details and invites. Active use renews it; it expires after 30 minutes idle or 24 hours total.",
        "Nonce: "+nonce, "Issued At: "+issued, "Valid for 120 seconds. No token transfers or approvals.",
      ].join("\n");
      say("请在钱包中核对操作内容并签名。");
      const hex = Array.from(new TextEncoder().encode(message), b => b.toString(16).padStart(2,"0")).join("");
      const signature = await provider.request({method:"personal_sign",params:["0x"+hex,owner]});
      await check();
      if (current !== epoch) return;
      credentials = {nonce,issued,signature,start_session:true};
      }
      const res = await fetch(config.endpoint+"/functions/v1/wallet-admin",{
        method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
        body:JSON.stringify({admin:owner,action,id,applicant,...credentials,...(row?.announcement?{announcement:row.announcement}:{}),...(row?.reward_receipt?{reward_receipt:row.reward_receipt}:{}),...(action==="reward_ledger_read"?{reward_page:row?.reward_page??{limit:20}}:{})}),
        signal:AbortSignal.timeout(20000),redirect:"error",cache:"no-store",
      });
      if (!res.ok) throw Object.assign(new Error(), {status:res.status});
      const {result,session,receipt_verification,reward_ledger} = await res.json();
      await check();
      if (current !== epoch) return;
      adminSession = typeof session?.token === "string" && session.token.length <= 180 && Number.isFinite(session.expiresAt) && session.expiresAt > Date.now() ? session : undefined;
      sessionLabels(Boolean(adminSession));
      if(!adminSession||reward_ledger!==true)clearRewardLedger();
      else el("reward-ledger-load").hidden=false;
      if(announcementAction){
        if(action==="announcement_list"){showAnnouncements(result);say("已加载公告。");}
        else{
          showAnnouncements([result,...announcementRows.filter(item=>item.id!==result.id)].slice(0,50));
          if(action==="announcement_save"||editingAnnouncement?.id===result.id)resetAnnouncementEditor();
          say(action==="announcement_save"?"草稿已保存，会员还看不到。":action==="announcement_publish"?"公告已发布到会员消息中心。":"公告已归档，会员不再可见。");
        }
      }
      else if(action==="reward_ledger_read") showRewardLedger(result);
      else if(action==="admin_permissions") showPermissions(result);
      else if(action==="admin_stats") showStats(result);
      else if(action==="admin_audit") showAudit(result);
      else if (action === "member_so_balance") {
        const d=result?.balanceRaw, ts=Date.parse(result?.checkedAt);
        if(result?.wallet!==applicant||typeof d!=="string"||!/^(0|[1-9][0-9]{0,77})$/.test(d)||!Number.isFinite(ts))throw new Error();
        const base=10n**18n,raw=BigInt(d),fraction=(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
        article.textContent=(raw/base).toLocaleString("zh-CN")+(fraction?"."+fraction:"")+" SO（"+new Date(ts).toLocaleString("zh-CN")+" 查询）";
        say("已读取该会员钱包的 SO 余额。");
      }
      else if(action==="reward_receipt_verify"){
        const labels={recorded:"凭证已核验并登记，不会再次发放。",already_recorded:"该凭证已登记，没有重复入账。",not_verified:"暂未核验通过：交易尚未最终确认，或不匹配。本次未入账。",receipt_conflict:"凭证与其他奖励记录冲突，本次未入账。",another_receipt_recorded:"该奖励已有其他凭证，无需重复提交。",not_prepared:"该申请没有待核验的奖励记录。"};
        if(!Object.hasOwn(labels,result?.state))throw Error();
        article.textContent=labels[result.state];
      }
      else if (action === "member_directory") showMembers(result,receipt_verification);
      else if (action === "queue") show(result);
      else if (action === "invite_list") showLedger(result);
      else if (action === "invite_revoke") {
        if (result?.id!==id || result?.state!=="revoked") throw new Error();
        article.remove();
        say("未使用的邀请码已撤销。可重新签名查询台账。");
      }
      else if (action === "invite_issue_3h") {
        const expires = new Date(result?.expiresAt);
        if (!/^[a-f0-9]{64}$/.test(result?.code ?? "") || !Number.isFinite(expires.getTime())) throw new Error();
        el("invite-code").textContent = result.code;
        el("invite-expiry").textContent = "有效期至 " + expires.toLocaleString("zh-CN") + "，仅可用一次。请只发给指定申请人。";
        inviteResult.hidden = false;
        say("已生成邀请码。本页面不会保存此邀请码。");
      }
      else {
        if (result.id !== id || result.status !== (action==="approve"?"approved":"rejected")) throw new Error();
        article.remove();
        say(action === "approve" ? "已通过申请。未发放 SO。" : "已拒绝申请。");
      }
      el("exit").hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => clear("会话已结束，请重新签名登录。"),adminSession ? Math.max(0,adminSession.expiresAt-Date.now()) : 300000);
    } catch (e) {
      if (current !== epoch) return;
      if(action==="reward_ledger_read"&&e.status!==401&&e.status!==403){el("reward-ledger-note").textContent="暂时无法加载台账，请重试。";return;}
      if(action==="reward_receipt_verify"&&e.status!==401&&e.status!==403){article.textContent=e.status===409?"请求已处理或重复，请查询记录。":"暂时无法确认核验结果，请勿再次转账。";return;}
      if(e.status===403&&action.startsWith("announcement_")){clearConsole();say("仅超级管理员可以管理公告。");}
      else if(e.status===409&&action.startsWith("announcement_"))say("公告已被修改，请重新读取后再操作。");
      else if(e.status===400&&action.startsWith("announcement_"))say("公告内容无效，请检查标题与正文。");
      else if (e.status === 403 && action==="admin_audit") {el("audit-view").replaceChildren();say("此功能仅超级管理员可用。");}
      else if (e.status === 403) clear("当前钱包没有审核权限。");
      else if (e.status === 429) clear("请求太频繁，请稍后重试。");
      else if (e.status === 409) clear("申请状态已变化或签名已用过，请重新查询。");
      else if (e.status === 401) clear("会话或签名已失效，请重新签名登录。");
      else if (action==="member_so_balance") {
        article.textContent=e.status===404?"该钱包已不在通过审核的会员名单中。":"暂时无法读取链上余额，可重试。";
        say("未取得 SO 余额。");
      }
      else if (e.code === 4001) clear("已取消签名。");
      else if (e.message === "wallet") clear("请检查钱包账户和 BNB Smart Chain 网络。");
      else clear("无法确认操作结果，请重新查询申请状态。");
    } finally {
      if (current === epoch) busy = statsButton.disabled = auditButton.disabled = permissions.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
    }
  }
  statsButton.disabled = auditButton.disabled = permissions.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
  statsButton.onclick=()=>run("admin_stats");
  auditButton.onclick=()=>run("admin_audit");
  permissions.onclick=()=>run("admin_permissions");
  issue.onclick = () => run("invite_issue_3h");
  load.onclick = () => run("queue");
  ledger.onclick = () => run("invite_list");
  sessionLabels(false);
  say("请使用已授权的管理员钱包。");
})();

