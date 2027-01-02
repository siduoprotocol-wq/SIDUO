(() => {
  "use strict";
  // Set public values only at build time on a reviewed host.
  const config = location.origin === "https://siduoprotocol.com" ? {"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","siteKey":"0x4AAAAAAGm24om0ixpgoVu7","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"} : null;
  if (!config?.siteKey || !config.publishableKey || !config.endpoint) return;
 const handoffKeys={forward:"siduo-formal:member-shop:v1",back:"siduo-formal:shop-member:v1"};
 const handoffWallet=/^0x[a-f0-9]{40}$/, handoffCode=/^[0-9a-f]{64}$/;
 function stashHandoff(key,value,wallet){
   if(value?.wallet!==wallet || !handoffWallet.test(wallet) || !handoffCode.test(value.code??"") ||
      !Number.isFinite(value.expiresAt)||value.expiresAt<=Date.now()||value.expiresAt>Date.now()+35000)throw Error("HANDOFF");
   sessionStorage.setItem(key,JSON.stringify({code:value.code,wallet,expiresAt:value.expiresAt}));
 }
 function consumeHandoff(key){
   try{const raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);
     if(!raw||raw.length>240)return null;
     const d=JSON.parse(raw);
     return handoffWallet.test(d.wallet??"")&&handoffCode.test(d.code??"")&&Number.isFinite(d.expiresAt)&&d.expiresAt>Date.now()&&d.expiresAt<=Date.now()+35000?d:null;
   }catch{return null;}
 }
 async function exchangeHandoff(payload){
   const res=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff",{
     method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
     body:JSON.stringify(payload),signal:AbortSignal.timeout(9000),cache:"no-store",redirect:"error"
   });
   if(!res.ok)throw Error("HANDOFF");
   return res.json();
 }
  const el = id => document.getElementById(id);
  const say = message => el("memberNotice").textContent = message;
  const login = el("login");
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Mac/i.test(navigator.platform ?? "") && navigator.maxTouchPoints > 1);
  let pendingMobileSign, mobileSignTimer;
  let mobileConnected=false, captchaLoading=false;
  const refresh = el("refresh");
  const issue = el("inviteIssue");
  const inviteStatus = msg => el("inviteNote").textContent = msg;
  let eligible = false;
  const fields = ["account", "reviewStatus", "submittedAt", "reviewedAt"];
  const names = {pending:"等待审核", approved:"已通过审核", rejected:"未通过审核", paid:"已标记发放"};
  const date = value => value ? new Date(value).toLocaleString("zh-CN", {hour12:false}) : "尚未审核";
  const panes = ["Profile","Assets","Recharge","Orders","Rewards","Invites","Rights","Messages","Security"];
  function pickPane(name) {
    if (!panes.includes(name)) return;
    for (const pane of panes) {
      el("memberPane"+pane).hidden = pane !== name;
      if (pane === name) el("memberTab"+pane).setAttribute("aria-current","true");
      else el("memberTab"+pane).removeAttribute("aria-current");
    }
  }
  for (const pane of panes) el("memberTab"+pane).onclick = () => openPane(pane);
  let campaignRead=0;
  async function loadOwnCampaigns(){
    if(!session||!eligible){el("campaign-benefits").textContent="会员审核通过后可查看当前活动。";return;}
    const id=version,wallet=address,loginSession=session,read=++campaignRead;
    const current=()=>read===campaignRead&&id===version&&wallet===address&&loginSession===session&&eligible&&Date.now()<deadline;
    const active=el("campaign-benefits"), rewards=el("campaign-own-rewards"), notices=el("campaign-notices");
    const labels={signup:"注册奖励",invite:"邀请奖励"};
    const textNode=value=>{const p=document.createElement("p");p.textContent=value;return p;};
    const amount=value=>String(value).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
    const timeCN=value=>new Date(value).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
    try{
      await check(id);
      const d=await post("wallet-member",{action:"member_reward_campaign",session});
      await check(id);
      if(!current())return;
      if(!Array.isArray(d.active)||!Array.isArray(d.entries)||d.entries.length>50)throw Error();
      active.replaceChildren(...(d.active.length?d.active.map(c=>textNode(labels[c.kind]+" · "+c.title+"：每位 "+amount(c.amount)+" SO消费额度（审核通过后符合条件，"+(c.endsAt==="infinity"?"长期有效，管理员可暂停":"有效至北京时间 "+timeCN(c.endsAt))+"）")):[textNode("目前没有进行中的奖励活动。")]));
      const seen=new Set(),rows=[],events=[];
      for(const e of d.entries){
        if(!e||!Object.hasOwn(labels,e.kind)||typeof e.id!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.id)||seen.has(e.id)||typeof e.amount!=="string"||!/^\d+(\.\d+)?$/.test(e.amount))throw Error("FORMAT");
        seen.add(e.id);
        const verified=e.dispatchState==="confirmed"&&e.chainId===56&&/^0x[a-f0-9]{64}$/.test(e.chainTxHash??"")&&Number.isFinite(Date.parse(e.chainConfirmedAt));
        const prefix=labels[e.kind]+" · "+amount(e.amount)+" SO · ";
        const credited=e.creditState==="granted_credit_only"&&Number.isFinite(Date.parse(e.creditGrantedAt));
        if(credited&&(verified||e.dispatchState==="processing"||e.dispatchState==="confirmed"||e.reportedAt)){
          rows.push(textNode(prefix+"奖励记录待复核，不重复记账"));
        }else if(credited){
          const label=labels[e.kind]+" · "+amount(e.amount)+" SO 消费奖励额度已记账 · "+timeCN(e.creditGrantedAt)+"（北京时间）";
          rows.push(textNode(label+"；不可兑换、提现或转让。"));
          events.push({at:Date.parse(e.creditGrantedAt),node:textNode(label)});
        }else if(verified){
          const makeConfirmed=()=>{const p=textNode(prefix+"链上已确认到账 · "+timeCN(e.chainConfirmedAt)+"（北京时间） ");const link=document.createElement("a");link.href="https://bscscan.com/tx/"+e.chainTxHash;link.target="_blank";link.rel="noopener noreferrer";link.textContent="查看链上交易";p.append(link);return p;};
          rows.push(makeConfirmed());events.push({at:Date.parse(e.chainConfirmedAt),node:makeConfirmed()});
        }else if(e.dispatchState==="processing"||e.dispatchState==="confirmed"){
          rows.push(textNode(prefix+"发放处理中，尚未核验到账"));
        }else if(e.reportedAt){
          rows.push(textNode(prefix+"管理员已登记发放 · "+e.txHash));
          if(Number.isFinite(Date.parse(e.reportedAt)))events.push({at:Date.parse(e.reportedAt),node:textNode(labels[e.kind]+" "+amount(e.amount)+" SO，管理员已登记发放（"+timeCN(e.reportedAt)+"）。")});
        }else rows.push(textNode(prefix+"待核对资格；新奖励按消费额度记账，历史记录不自动补发"));
      }
      rewards.replaceChildren(...rows);
      const signupDecision={limit_reached:"本次注册环境的两次注册奖励名额已用完。会员注册和邀请权益不受影响。",unavailable:"未能确认本次注册环境，未计入注册奖励。会员注册和邀请权益不受影响。",no_campaign:"审核时没有有效的注册奖励活动。"}[d.signupEnvironmentDecision];
      if(signupDecision)rewards.append(textNode(signupDecision));
      notices.replaceChildren(...events.sort((a,b)=>b.at-a.at).map(x=>x.node));
    }catch(error){
      if(!current())return;
      if(error.message==="wallet"){changed();return;}
      if(error.status===401){expired();return;}
      active.replaceChildren(textNode("暂时无法查询推广活动。"));rewards.replaceChildren(textNode("暂时无法读取奖励记录。"));notices.replaceChildren();
    }
  }



  let officialAnnouncementRead=0;
  async function readOfficialAnnouncements(){
    const box=el("official-announcement-list"), state=el("official-announcement-state"), seq=++officialAnnouncementRead, id=version;
    box.replaceChildren();
    if(!session||!eligible){state.textContent="会员审核通过后可查看系统公告。";return;}
    state.textContent="正在读取公告…";
    const applicable=()=>id===version&&seq===officialAnnouncementRead&&session&&eligible&&Date.now()<deadline;
    try{
      await check(id); if(!applicable())return;
      const d=await post("wallet-member",{action:"member_system_announcements",session});
      await check(id); if(!applicable())return;
      if(!Array.isArray(d.rows)||d.rows.length>30||d.rows.some(r=>typeof r?.title!=="string"||typeof r?.content!=="string"||!Number.isFinite(Date.parse(r.published_at))))throw Error("announcement");
      for(const item of d.rows){
        const li=document.createElement("li"),header=document.createElement("strong"),detail=document.createElement("p"),when=document.createElement("small");
        header.textContent=item.title;detail.textContent=item.content;detail.style.whiteSpace="pre-wrap";when.textContent=date(item.published_at);
        li.append(header,detail,when);box.append(li);
      }
      state.textContent=d.rows.length?"":"暂无系统公告。";
    }catch(e){if(applicable())state.textContent="暂时无法读取公告，可点刷新重试。";}
  }
  el("official-announcement-refresh").onclick=()=>void readOfficialAnnouncements();


  let tierReadSeq=0,tierWriteBusy=false;
  const selfTierStatus=el("tier-member-state"), selfTierOptions=el("tier-member-options"), selfTierHistory=el("tier-member-history");
  function clearSelfTiers(){tierReadSeq++;tierWriteBusy=false;selfTierStatus.textContent="";selfTierOptions.replaceChildren();selfTierHistory.replaceChildren();}
  async function selfTierRequest(op,data){
    const id=version,token=session;if(!eligible||!token||Date.now()>=deadline)throw Object.assign(Error(),{status:401});
    await check(id);
    const answer=await post("wallet-member",{action:"member_tiers",session:token,op,...(data?{data,operation_nonce:crypto.randomUUID().replaceAll("-","")}:{})});
    await check(id);if(id!==version||token!==session||!eligible||Date.now()>=deadline)throw Object.assign(Error(),{status:401});
    return answer.result;
  }
  async function refreshSelfTiers(){
    if(tierWriteBusy)return;
    if(!eligible||!session){clearSelfTiers();selfTierStatus.textContent="会员审核通过后可选择等级。";return;}
    const id=version,seq=++tierReadSeq;selfTierStatus.textContent="正在读取等级…";
    try{
      const data=await selfTierRequest("read");
      if(id!==version||seq!==tierReadSeq)return;
      if(!Array.isArray(data.tiers)||!Array.isArray(data.history))throw Error();
      renderSelfTiers(data);
      selfTierStatus.textContent="";
    }catch(e){if(id===version&&seq===tierReadSeq)selfTierStatus.textContent="暂时无法读取等级，请刷新。";}
  }
  function renderSelfTiers(data){
    const line=(tag,txt)=>{const node=document.createElement(tag);node.textContent=txt;return node;};
    const btn=(label,click)=>{const n=line("button",label);n.type="button";n.className="provider-choice";n.onclick=click;return n;};
    const pending=data.history.find(r=>r.state==="pending");
    selfTierOptions.replaceChildren();
    selfTierHistory.replaceChildren();
    selfTierOptions.append(line("p",data.current?"当前等级："+data.current.tier_name:"当前等级：普通会员"));
    if(data.current?.benefits)selfTierOptions.append(line("p","当前等级权益："+data.current.benefits));
    if(!data.tiers.length)selfTierOptions.append(line("p","暂无开放申请的等级。"));
    for(const t of data.tiers){
      const card=document.createElement("article");
      card.append(line("h4",t.name),line("p","申请条件："+t.requirements),line("p","对应权益："+t.benefits));
      const already=data.current?.tier_id===t.id;
      const apply=btn(already?"当前等级":"申请此等级",()=>{if(confirm("请确认你已阅读「"+t.name+"」的条件。提交后由管理员审核，当前等级不会立即改变。"))void changeSelfTier("apply",{id:t.id,revision:t.revision});});
      apply.disabled=Boolean(pending)||already;card.append(apply);selfTierOptions.append(card);
    }
    if(data.history.length){
      selfTierHistory.append(line("h4","申请记录"));
      for(const r of data.history){
        const row=line("p",r.tier_name+" · "+({pending:"待审核",approved:"已通过",rejected:"未通过",cancelled:"已取消"}[r.state]??"状态待核对"));
        if(r.state==="pending")row.append(" ",btn("撤回申请",()=>{if(confirm("撤回本次等级申请？"))void changeSelfTier("cancel",{id:r.id});}));
        selfTierHistory.append(row);
      }
    }
  }
  async function changeSelfTier(op,data){
    if(tierWriteBusy)return;
    const id=version;tierWriteBusy=true;tierReadSeq++;
    try{await selfTierRequest(op,data);if(id!==version)return;tierWriteBusy=false;await refreshSelfTiers();if(id===version&&!selfTierStatus.textContent)selfTierStatus.textContent=op==="apply"?"已提交，等待管理员审核。":"已撤回申请。";}
    catch(e){if(id===version)selfTierStatus.textContent=e.status===409?"已存在待审核申请，或等级条件已更新。请刷新后再选择。":"暂未确认结果，请先刷新。";}
    finally{if(id===version)tierWriteBusy=false;}
  }
  el("tier-member-refresh").onclick=()=>void refreshSelfTiers();

  let tradeMemberSeq=0;
  function clearOwnTradeRewards(){tradeMemberSeq++;el("trade-member-status").textContent="";el("trade-member-entries").replaceChildren();}
  async function loadOwnTradeRewards(){
    if(!session||!eligible){el("trade-member-status").textContent="会员审核通过后可查看交易贡献奖励。";return;}
    const request=++tradeMemberSeq,id=version,wallet=address,token=session;
    const active=()=>request===tradeMemberSeq&&id===version&&wallet===address&&token===session&&eligible;
    const status=el("trade-member-status"),list=el("trade-member-entries");
    status.textContent="正在查询…";list.replaceChildren();
    try{
      await check(id);
      const result=(await post("wallet-trade-rewards",{op:"member_read",session:token})).result;
      await check(id);if(!active())return;
      if(!result||!Array.isArray(result.entries)||result.entries.length>100)throw Error("FORMAT");
      const labels={pending:"待审核 · 奖励资格",approved:"审核通过 · SO 尚未发放",rejected:"未通过审核 · 不发放"};
      const rows=result.entries.map(x=>{
        if(!["buyer","seller"].includes(x.side)||!Object.hasOwn(labels,x.status)||typeof x.so_amount!=="string"||!/^[0-9]+(\.[0-9]+)?$/.test(x.so_amount)||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x.order_id)||!Number.isFinite(Date.parse(x.created_at)))throw Error("FORMAT");
        const li=document.createElement("li");
        const amount=x.so_amount.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
        li.textContent=(x.side==="buyer"?"买家":"卖家")+" · "+amount+(x.source==="v3"?" SO 链上奖励资格 · ":" SO 历史奖励记录 · ")+labels[x.status]+" · 订单 "+x.order_id+" · "+new Date(x.created_at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});return li;
      });
      list.replaceChildren(...rows);status.textContent=rows.length?"已更新。奖励资格不是消费积分，也不代表 SO 已发入钱包；实际到账须链上核验。":"暂无交易贡献奖励记录。";
    }catch(e){if(active()){if(e.status===401){expired();return;}if(e.message==="wallet"){changed();return;}status.textContent="暂时无法查询交易贡献奖励。";}}
  }
  el("trade-member-refresh").onclick=()=>void loadOwnTradeRewards();

  function openPane(name) {
    if(name==="Recharge"&&(!session||!eligible||Date.now()>=deadline))return;
    pickPane(name);
    if(name==="Rewards")void loadOwnTradeRewards();
    if(name==="Assets"||name==="Rewards")void readCredit();
    if(name==="Rights")void refreshSelfTiers();
    if(["Rights","Rewards","Messages"].includes(name))void loadOwnCampaigns();
    if(name==="Messages")void readOfficialAnnouncements();
    if(name==="Invites")void readInvitations();
    if(name==="Messages"||name==="Rewards")void readRewardNotices();
    if((name==="Messages"||name==="Recharge"||name==="Orders")&&session&&eligible)void exchange?.refresh();
    if(name==="Assets"&&session&&eligible)void dailyPrice?.load();
  }
  let noticeRead=0;
  const noticePanels=()=>[["rewardNoticeState","rewardNoticeList"],["rewardHistoryState","rewardHistoryList"]];
  function showRewardNotices(message,rows=[]){
    for(const [state,list] of noticePanels()){
      el(state).textContent=message;el(list).replaceChildren();
      for(const row of rows){
        const item=document.createElement("li");
        item.textContent="历史邀请奖励登记（未核验实际发放或到账） · "+date(row.reportedAt);
        el(list).append(item);
      }
    }
  }
  async function readRewardNotices(){
    if(!session||!eligible)return showRewardNotices("会员审核通过后可查看邀请奖励通知。");
    const id=version, read=++noticeRead;
    const current=()=>id===version&&read===noticeRead&&session&&eligible&&Date.now()<deadline;
    showRewardNotices("正在读取邀请奖励通知…");
    try{
      await check(id);if(!current())return;
      const result=await post("wallet-member",{action:"member_reward_notices",session});
      await check(id);if(!current())return;
      if(!Array.isArray(result.rows)||result.rows.length>50||result.rows.some(r=>!r||!Number.isFinite(Date.parse(r.reportedAt))))throw new Error();
      showRewardNotices(result.rows.length?"历史管理员登记，不代表实际发放或链上到账；不计入新增消费奖励额度，不自动补发。":"暂无历史邀请奖励登记。",result.rows);
    }catch(error){
      if(!current())return;
      if(error.message==="wallet")return changed();
      if(error.status===401)return expired();
      showRewardNotices("暂时无法读取，请重新打开此栏目。");
    }
  }
  for (const btn of document.querySelectorAll("[data-member-shortcut]")) btn.onclick = () => {
    openPane(btn.dataset.memberShortcut);
    el("memberTab"+btn.dataset.memberShortcut).focus();
  };
  pickPane("Profile");
  // BEGIN OWN-INVITATION-READ MODEL (standalone and tested)
  function parseOwnInvitations(rows){
    const labels={pending:"待审核",approved:"已通过",rejected:"未通过",unknown:"状态待核对"};
    if(!Array.isArray(rows)||rows.length>50)throw Error("history");
    return rows.map(r=>{
      if(!r||!Object.hasOwn(labels,r.status)||!Number.isFinite(Date.parse(r.application_at)))throw Error("history");
      if(!Object.hasOwn(r,"wallet_mask"))return {wallet:"受邀用户（身份暂未同步）",review:labels[r.status],status:r.status,applicationAt:r.application_at};
      if(r.wallet_mask!==null&&(typeof r.wallet_mask!=="string"||!/^0x[0-9a-f]{4}…[0-9a-f]{4}$/.test(r.wallet_mask)))throw Error("history wallet");
      return {wallet:r.wallet_mask||"受邀用户（身份待核对）",review:labels[r.status],status:r.status,applicationAt:r.application_at};
    }).sort((a,b)=>Date.parse(b.applicationAt)-Date.parse(a.applicationAt));
  }
  // END OWN-INVITATION-READ MODEL

  let inviteRead=0;
  async function readInvitations() {
    if(!session||!eligible||Date.now()>=deadline)return;
    const id=version, read=++inviteRead;
    const current=()=>id===version&&read===inviteRead&&session&&eligible&&Date.now()<deadline;
    const state=el("invite-history-state"), list=el("invite-history-list");
    list.replaceChildren();state.textContent="正在读取邀请记录…";
    el("invite-history-refresh").disabled=true;
    try{
      await check(id);if(!current())return;
      const result=await post("wallet-member",{action:"member_invitation_history",session});
      await check(id);if(!current())return;
      const rows=parseOwnInvitations(result.rows);
      for(const row of rows){
        const item=document.createElement("li"), wallet=document.createElement("strong"),
          review=document.createElement("span"), time=document.createElement("time");
        wallet.textContent=row.wallet;
        review.textContent="注册审核："+row.review;
        time.dateTime=new Date(row.applicationAt).toISOString();
        time.textContent="注册时间："+new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(row.applicationAt))+"（北京时间）";
        item.append(wallet,time,review);list.append(item);
      }
      state.textContent=rows.length?"最近 "+rows.length+" 笔 · 已通过 "+rows.filter(r=>r.status==="approved").length+" 笔 · 待审核 "+rows.filter(r=>r.status==="pending").length+" 笔":"暂无通过你的链接提交的注册申请。";
    }catch(error){
      if(!current())return;
      if(error.message==="wallet")return changed();
      if(error.status===401)return expired();
      state.textContent="暂时无法读取邀请记录，请重试。";
    }finally{if(id===version&&read===inviteRead)el("invite-history-refresh").disabled=false;}
  }
  el("invite-history-refresh").onclick=readInvitations;

  let creditRead=0;
  function resetCredit(){
    creditRead++;
    for(const key of ["creditAssetBalance","creditRewardBalance"])el(key).textContent="登录后查询";
    for(const key of ["creditAssetState","creditRewardState"])el(key).textContent="";
    el("creditGrantHistory").replaceChildren();
  }
  async function readCredit(){
    if(!eligible||!session||Date.now()>=deadline)return;
    const read=++creditRead, id=version, loginSession=session, wallet=address;
    const current=()=>read===creditRead&&id===version&&loginSession===session&&wallet===address&&eligible&&Date.now()<deadline;
    const status=text=>{for(const key of ["creditAssetState","creditRewardState"])el(key).textContent=text;};
    const balance=text=>{for(const key of ["creditAssetBalance","creditRewardBalance"])el(key).textContent=text;};
    const fmt=raw=>{if(typeof raw!=="string"||!/^\d{1,78}$/.test(raw))throw Error("FORMAT");const digits=raw.padStart(19,"0"),fraction=digits.slice(-18).replace(/0+$/,"");return (BigInt(digits.slice(0,-18))).toString()+(fraction?"."+fraction:"");};
    balance("正在查询…");status("");el("creditGrantHistory").replaceChildren();
    try{
     await check(id);const r=await post("wallet-member",{action:"member_reward_credit",session:loginSession});await check(id);
     if(!current())return;
     if(r?.status!=="ok"||r.redeemable!==false||r.transferable!==false||r.withdrawable!==false||!Array.isArray(r.recent)||r.recent.length>20)throw Error("FORMAT");
     balance(fmt(r.available_raw)+" SO 消费额度");
     status((r.auto_issue_enabled?"已启用自动记账。":"自动记账尚未启用。")+(r.credit_spending_enabled?"可用于符合条件的商品。":"消费入口尚未启用。")+"不可兑换、提现或转让。");
     const labels={signup:"注册奖励",invite:"邀请奖励","trade-buyer":"买家交易奖励","trade-seller":"卖家交易奖励"};
     const rows=r.recent.map(x=>{if(!Object.hasOwn(labels,x.kind)||!Number.isFinite(Date.parse(x.granted_at)))throw Error("FORMAT");const p=document.createElement("p");p.textContent=labels[x.kind]+" · "+fmt(x.amount_raw)+" SO消费额度 · "+new Date(x.granted_at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"});return p});
     el("creditGrantHistory").replaceChildren(...rows);
    }catch(e){if(current()){balance("暂无法确认");status("请稍后刷新额度，勿依据旧画面交易。");}}
  }
  el("refreshCredit").onclick=readCredit;

  let balanceRead = 0;
  const setSo = (text, checkedAt = "") => {
    el("summarySo").textContent = el("assetSo").textContent = text;
    for (const id of ["summarySoTime", "assetSoTime"]) {
      const time = el(id);
      if (time) { time.textContent = checkedAt ? "更新于 " + checkedAt : ""; time.hidden = !checkedAt; }
    }
  };
  function balanceTimeout(promise) {
    let timeout;
    return Promise.race([promise,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error("timeout")),10000);})]).finally(()=>clearTimeout(timeout));
  }
  async function readSo() {
    if (!session || !address || Date.now() >= deadline) return;
    const id = version, requestId = ++balanceRead, owner = address;
    const current = () => id === version && requestId === balanceRead && session && address === owner && Date.now() < deadline;
    void readCredit();
    setSo("正在读取…");
    el("retrySo").hidden = true;
    try {
      await balanceTimeout(check(id));
      if (!current()) return;
      const result = await balanceTimeout(provider.request({method:"eth_call",params:[{
        to:"0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f",
        data:"0x70a08231"+owner.slice(2).padStart(64,"0")
      },"latest"]}));
      await balanceTimeout(check(id));
      if (!current()) return;
      if (!/^0x[0-9a-f]{64}$/i.test(result)) throw new Error("invalid balance");
      const digits = BigInt(result).toString().padStart(19,"0");
      const fraction = digits.slice(-18).replace(/0+$/,"");
      setSo(digits.slice(0,-18) + (fraction ? "."+fraction : "") + " SO", date(new Date().toISOString()));
    } catch (error) {
      if (!current()) return;
      if (error.message === "wallet") return changed();
      setSo("暂时无法查询");
      el("retrySo").hidden = false;
    }
  }
  el("retrySo").onclick = readSo;
  let provider, timer, session, address, deadline;
  let token = "", version = 0, busy = false;
  async function readClosedR2Quote(offerId,wholeSO){
    const current=version,s=session;
    if(!eligible||!s||Date.now()>=deadline)throw Error("login");
    await check(current);
    const x=await post("wallet-member",{action:"member_recharge_r2_quote",session:s,offer_id:offerId,whole_so:wholeSO});
    await check(current);
    if(current!==version||s!==session||!eligible||Date.now()>=deadline)throw Error("wallet");
    return x.result;
  }
  async function r2PilotCall(op,fields={}){
    const current=version,s=session; if(!eligible||!s||Date.now()>=deadline)throw Error("login");
    await check(current);
    const actions={status:"member_recharge_r2_status",issue:"member_recharge_r2_issue",verify:"member_recharge_r2_verify"};
    const x=await post("wallet-member",{action:actions[op],session:s,...fields});
    await check(current);if(current!==version||s!==session||!eligible||Date.now()>=deadline)throw Error("wallet");
    return x.result;
  }
  const readR2PilotStatus=()=>r2PilotCall("status");
  const pilotUI={readStatus:readR2PilotStatus,call:r2PilotCall,flow:()=>window.SiduoR2Wallet?.flow({getWallet:()=>provider,sessionActive:()=>Boolean(eligible&&session&&Date.now()<deadline),storage:localStorage,locks:navigator.locks,confirmUser:(kind,fee)=>confirm((kind==="approve"?"仅授权本笔 USDT 金额": "支付本笔 USDT · 不会再次发起付款")+"。\n预计 Gas 上限："+fee+" BNB。钱包出现风险提示时请取消。")})};
  async function generalCall(op,fields={}){
    const current=version,s=session;if(!eligible||!s||Date.now()>=deadline)throw Error("login");
    await check(current);
    const actions={status:"member_recharge_general_status",issue:"member_recharge_general_issue",verify:"member_recharge_general_verify"};
    const x=await post("wallet-member",{action:actions[op],session:s,...fields});
    await check(current);if(current!==version||s!==session||!eligible||Date.now()>=deadline)throw Error("wallet");
    return x.result;
  }
  const generalUI={readStatus:()=>generalCall("status"),call:generalCall,member:()=>address,
    flow:()=>window.SiduoGeneralWallet?.flow({member:address,getWallet:()=>provider,sessionActive:()=>Boolean(eligible&&session&&Date.now()<deadline),storage:localStorage,locks:navigator.locks,confirmUser:(kind,fee)=>confirm((kind==="approve"?"仅授权本单 USDT 金额":"支付本单 USDT")+"。预计 Gas 上限："+fee+" BNB。钱包出现风险提示请取消。")})};
  const exchange=window.SiduoManualExchange?.mount(el("manual-exchange"),"member",async(op,data)=>{
    const current=version, currentSession=session;
    if(!eligible||!session||Date.now()>=deadline)throw Object.assign(Error("login"),{status:401});
    if(op==="accept_offer"||op==="accept_amount")throw Object.assign(Error("recharge_closed"),{status:409});
    const result=await post("wallet-member",{action:"manual_exchange",session:currentSession,op,data});
    if(current!==version||currentSession!==session||!eligible||Date.now()>=deadline)throw Error("wallet");
    return result.result;
  },el("manual-exchange-notices"),el("member-exchange-orders"),(refreshNeeded)=>{
    if(!session||!eligible)return;
    if(refreshNeeded)openPane("Orders");
    else pickPane("Orders");
    el("memberTabOrders").focus();
  },undefined,readClosedR2Quote,pilotUI,generalUI);

  const dailyPrice=window.SiduoDailyPrice?.mount(el("member-so-price"),{read:async()=>{
    const id=version,currentSession=session;
    if(!eligible||!currentSession||Date.now()>=deadline)throw Error("login");
    await check(id);
    const data=await post("wallet-member",{action:"algorithm_reference_price",session:currentSession});
    await check(id);
    if(id!==version||session!==currentSession||!eligible||Date.now()>=deadline)throw Error("login");
    return data.result;
  }});
  function render() {
    el("member-so-price").hidden=!session||!eligible;
    login.disabled = busy || Boolean(session) || (mobile ? mobileConnected && !token && !pendingMobileSign : !token);
    if(mobile){
      el("captcha").hidden = !mobileConnected || Boolean(pendingMobileSign);
      login.textContent = pendingMobileSign ? "签名登录" : !mobileConnected ? "连接注册钱包" : token ? "准备登录签名" : "请完成人机验证";
    }
    refresh.disabled = busy || !session;
    issue.disabled = busy || !session || !eligible;
    el("memberInvite").hidden = !session || !eligible;
    if(el("manual-exchange"))el("manual-exchange").hidden=!session||!eligible;
    el("memberTabRecharge").hidden=!session||!eligible;
    el("memberTabOrders").hidden=!session||!eligible;
    if((!session||!eligible)&&(!el("memberPaneOrders").hidden||!el("memberPaneRecharge").hidden))pickPane("Profile");
    const shop = el("memberShop");
    if (shop) shop.hidden = !session || !eligible;
    const orderNoticeLink=el("memberMessageOrdersLink");if(orderNoticeLink)orderNoticeLink.hidden=!session||!eligible;
    el("memberInviteShortcut").hidden = !session || !eligible;
    el("inviteLocked").hidden = eligible;
    el("invite-history").hidden = !session || !eligible;
    if(!eligible){
      el("invite-history-list").replaceChildren();
      el("invite-history-state").textContent="";
    }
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
  function clear(message, reloadCaptcha=true) {
    eligible = false;
    clearInvite();
    version++;
    clearTimeout(timer);
    clearTimeout(mobileSignTimer);
    pendingMobileSign=undefined;
    mobileConnected=false;
    for (const event of ["accountsChanged", "chainChanged", "disconnect"]) {
      provider?.removeListener?.(event, changed);
    }
    provider = session = address = deadline = undefined;
    busy = false;
    balanceRead++;
    resetCredit();
    inviteRead++;
    noticeRead++;campaignRead++;
    exchange?.clear();
    dailyPrice?.clear();
    showRewardNotices("");
    clearSelfTiers();
    clearOwnTradeRewards();
    officialAnnouncementRead++;el("official-announcement-list").replaceChildren();el("official-announcement-state").textContent="";
    for(const id of ["campaign-benefits","campaign-own-rewards","campaign-notices"])el(id).replaceChildren();
    el("invite-history-refresh").disabled=false;
    setSo("");
    el("retrySo").hidden = true;
    for (const id of ["summaryStatus","summaryAccess","rightsStatus","rightsAccess"]) el(id).textContent = "";
    pickPane("Profile");
    for (const id of fields) el(id).textContent = "";
    render();
    resetCaptcha();
    render();
    say(message);
    if(reloadCaptcha && !mobile && !captchaLoading)loadCaptcha();
  }
  function changed() { clear("账户或网络已改变，请重新登录。"); }
  function expired() { clear("登录已过期，请重新登录。"); }
  el("logout").onclick = () => {
    document.body.dataset.siduoLogout = "member";
    clear("已退出会员。", false);
    try { sessionStorage.removeItem(handoffKeys.forward); sessionStorage.removeItem(handoffKeys.back); } catch {}
    setTimeout(() => { delete document.body.dataset.siduoLogout; }, 8000);
    location.replace("/");
  };
  window.addEventListener("pagehide", () => clear("请重新登录。",false));
  document.addEventListener("visibilitychange", () => {
    if (session && Date.now() >= deadline) expired();
  });
  async function post(route, body) {
    const response = await fetch(config.endpoint + "/functions/v1/" + route, {
      method: "POST", headers: { "Content-Type": "application/json", apikey: config.publishableKey },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      let verification;
      if(route==="wallet-member"&&body.action==="manual_exchange"&&body.op==="report"&&response.status===409){
        try{const info=await response.json();if(typeof info.verification==="string")verification=info.verification;}catch{}
      }
      throw Object.assign(new Error(),{status:response.status,route,verification});
    }
    return response.json();
  }
  const legacyStatement = "Sign in to SIDUO to view your registration status. No transfers or token approvals.";
  const referralStatement = "Sign in to SIDUO to view your member status, manage personal invitations and access the member marketplace and your storefront. No transfers or token approvals.";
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
  async function check(id, explainNetwork=false) {
    if (id !== version) throw new Error();
    const wallet = provider;
    const [accounts, chain] = await Promise.all([
      wallet.request({ method:"eth_accounts" }), wallet.request({ method:"eth_chainId" }),
    ]);
    if (id !== version) throw new Error();
    if (wallet !== window.ethereum || accounts?.[0]?.toLowerCase() !== address) throw Error("wallet");
    if (chain !== "0x38") throw Error(explainNetwork ? "chain" : "wallet");
  }
  function display(data) {
    const record = data.registration;
    if (data.wallet !== address || !record || !Object.hasOwn(names, record.status) ||
        !Number.isFinite(data.expires_at) || data.expires_at <= Date.now()) throw new Error();
    eligible = record.status === "approved" || record.status === "paid";
    if (!eligible) {clearInvite();dailyPrice?.clear();}
    el("account").textContent = address;
    el("reviewStatus").textContent = names[record.status];
    el("submittedAt").textContent = date(record.created_at);
    el("reviewedAt").textContent = date(record.reviewed_at);
    el("summaryStatus").textContent = names[record.status];
    el("summaryAccess").textContent = eligible ? "邀请和商城已可使用。开店及上架条件请查看商城。" : "你可以查看申请进度与当前钱包余额。";
    el("rightsStatus").textContent = "当前会员状态：" + names[record.status];
    el("rightsAccess").textContent = eligible ? "可使用个人邀请并浏览会员商城。商城目前不收款、不发货。" : "个人邀请和会员商城在审核通过后开放。";
    say("我的注册申请");
  }
  async function update(signingIn) {
    if (busy || (signingIn ? session || (!token && !pendingMobileSign && (!mobile || mobileConnected)) : !session)) return;
    const id = version;
    busy = true;
    render();
    try {
      if (signingIn) {
        let challenge, hex;
        if(pendingMobileSign){
          const prepared=pendingMobileSign;
          if(Date.now()>=Date.parse(prepared.challenge.expires_at))return clear("签名请求已过期，请重新验证。");
          if(prepared.provider!==window.ethereum || prepared.provider!==provider || prepared.address!==address)throw Error("wallet");
          ({challenge,hex}=prepared);
          pendingMobileSign=undefined;
          clearTimeout(mobileSignTimer);
        }else{
          if(!mobile || !mobileConnected){
            provider = window.ethereum;
            if (!provider?.request || !provider.on) return clear("请解锁钱包，并从钱包 App 内的浏览器打开会员中心。");
            say("请确认连接申请注册时使用的钱包。");
            const accounts = await provider.request({ method:"eth_requestAccounts" });
            if (id !== version) return;
            address = accounts?.[0]?.toLowerCase();
            if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error("wallet");
            for (const event of ["accountsChanged", "chainChanged", "disconnect"]) provider.on(event,changed);
            await check(id,true);
            if(mobile){
              mobileConnected=true;
              render();
              say("钱包已连接。请完成人机验证，然后签名登录。");
              loadCaptcha();
              return;
            }
          }
          await check(id,true);
          if (id !== version || !token) throw new Error();
          say("正在准备登录签名…");
          challenge = await post("wallet-challenge", { wallet: address, chainId: 56,
            purpose:"member-login", turnstileToken:token });
          await check(id);
          if (id !== version || !validate(challenge,address)) throw new Error("message");
          hex = Array.from(new TextEncoder().encode(challenge.message.replace(legacyStatement,referralStatement)), b => b.toString(16).padStart(2,"0")).join("");
          if(mobile){
            token="";
            pendingMobileSign={challenge,hex,provider,address};
            mobileSignTimer=setTimeout(() => {
              if(id===version && pendingMobileSign)clear("签名请求已过期，请重新验证。");
            },Date.parse(challenge.expires_at)-Date.now());
            say("钱包已连接。点「签名登录」，在钱包里确认 SIDUO 登录消息。登录不转账、不授予链上资产支出权限。");
            return;
          }
        }
        say("请在钱包中核对并签署登录消息。");
        const signature = await provider.request({ method:"personal_sign", params:["0x"+hex,address] });
        await check(id);
        if (id !== version || Date.now() >= Date.parse(challenge.expires_at)) throw new Error();
        const result = await post("wallet-member", { action:"login_member_workspace",wallet:address,chainId:56,nonce:challenge.nonce,signature });
        await check(id);
        if (id !== version || typeof result.session !== "string" || !result.session) throw new Error();
        display(result);
        session = result.session;
        token = "";
        deadline = Math.min(Date.now()+1800000,result.expires_at);
        timer = setTimeout(expired,deadline-Date.now());
        void readSo();
      } else {
        await check(id);
        if (id !== version || Date.now() >= deadline) throw new Error();
        const data = await post("wallet-member", { action:"status",session });
        await check(id);
        if (id === version) {
          display(data);
          if(typeof data.session!=="string"||!data.session||data.session.length>2048)throw Error("session");
          session=data.session; deadline=Math.min(Date.now()+1800000,data.expires_at);
          clearTimeout(timer);timer=setTimeout(expired,deadline-Date.now());void readSo();
        }
      }
    } catch (error) {
      if (id !== version) return;
      if (error.code === 4001) clear("已取消钱包操作。");
      else if (error.code === -32002) clear("钱包已有一条待确认请求。请先在钱包里处理，再返回重试。");
      else if (error.message === "chain") clear("钱包网络不对。请切换到 BNB Smart Chain 主网，再连接钱包。");
      else if (error.message === "wallet") clear("没读到已连接的账户，请解锁钱包并选中注册时的地址。");
      else if (error.message === "message") clear("登录消息校验失败，已停止签名。");
      else if (error.status === 404 && error.route === "wallet-member") clear("该钱包暂无注册申请。");
      else if (error.status === 429) clear("请求过于频繁，请等待 30 秒后重试。");
      else if (error.route==="wallet-challenge" && [400,403].includes(error.status) && mobileConnected) {
        resetCaptcha();
        say("钱包仍已连接，但服务器没有通过这次人机验证。请重新验证，不用重新连接钱包。");
      }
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
      inviteStatus("正在读取固定邀请链接…");
      const result = await post("wallet-member",{action:"member_fixed_invite",session});
      await check(id);
      if (id !== version || Date.now() >= deadline) return;
      if (result.kind !== "fixed" || !/^[a-f0-9]{64}$/.test(result.code ?? "")) throw new Error();
      el("inviteLink").value = new URL("/register.html#invite="+result.code,location.origin).href;
      el("inviteLinkGroup").hidden = false;
      inviteStatus("这是你的固定邀请链接，可长期重复使用。新申请仍须审核。");
    } catch (error) {
      if (id !== version) return;
      if (error.message === "wallet") changed();
      else if (error.status === 403) { eligible = false; clearInvite(); say("当前会员状态不能使用固定邀请链接。"); }
      else if (error.status === 401) expired();
      else inviteStatus("暂时无法读取固定邀请链接，请稍后重试。");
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
  // Visual transition only: no change to the one-time grant, wallet checks or session policy.
  let memberHandoffProgressSequence=0;
 function memberHandoffProgress(state) {
    const box=el("memberHandoffProgress");
    if(!box)return;
    const seq=++memberHandoffProgressSequence;
    if(state){document.body.dataset.siduoHandoff=state;box.textContent=state==="member-out"?"正在进入商城…":"正在恢复会员登录…";box.hidden=false;}
    else{delete document.body.dataset.siduoHandoff;box.hidden=true;}
    return seq;
  }
  window.addEventListener("pageshow",e=>{if(e.persisted)memberHandoffProgress(null);});
  const shopDestinations=new Map([[el("memberShopCatalogLink")||el("memberShop")?.querySelector("a"),"../shop/?v=app-entry-audit-20270102-2027"],[el("memberShopOrdersLink"),"../shop/?v=app-entry-audit-20270102-2027#siduo-shop=orders"],[el("memberMessageOrdersLink"),"../shop/?v=app-entry-audit-20270102-2027#siduo-shop=orders"],[el("memberShopFavoriteLink"),"../shop/?v=app-entry-audit-20270102-2027#siduo-shop=favorites"],[el("memberProfileFavoriteLink"),"../shop/?v=app-entry-audit-20270102-2027#siduo-shop=favorites"]]);
  const openShop=async event=>{
    let target=shopDestinations.get(event.currentTarget);if(!target)return;
    // A direct independent-store link may only select an exact same-origin
    // store UUID; all membership, wallet and handoff checks below still apply.
    if(event.currentTarget===el("memberShopCatalogLink")){
      const href=event.currentTarget.getAttribute("href")||"";
      if(/^\.\.\/shop\/\?store=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}(?:&v=app-entry-audit-20270102-2027)?$/.test(href))target=href;
    }
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(busy)return;
    const id=version;
    if(!session||!eligible||Date.now()>=deadline)return expired();
    const owner=address;busy=true;render();
    const transition=memberHandoffProgress("member-out");let leaving=false;
    try{
      await check(id);if(id!==version||Date.now()>=deadline)return;
      const grant=await exchangeHandoff({action:"issue",session});
      await check(id);if(id!==version||Date.now()>=deadline)return;
      stashHandoff(handoffKeys.forward,grant,owner);
      location.assign(new URL(target,location.href).href);leaving=true;setTimeout(()=>{if(memberHandoffProgressSequence===transition)memberHandoffProgress(null);},6000);
    }catch(error){
      if(id!==version)return;
      if(error.message==="wallet")return changed();
      say("暂时无法接续登录。可稍后重试，或在新标签页单独打开商城。");
    }finally{if(!leaving)memberHandoffProgress(null);if(id===version){busy=false;render();}}
  };
  for(const link of shopDestinations.keys())if(link)link.onclick=openShop;
  async function restoreMember(){
    const grant=consumeHandoff(handoffKeys.back);
    if(!grant)return;
    const id=version;
    busy=true;render();memberHandoffProgress("member-in");say("正在恢复会员登录…");
    try{
      provider=window.ethereum;
      if(!provider?.request||!provider.on)throw Error("wallet");
      address=grant.wallet;
      for(const event of ["accountsChanged","chainChanged","disconnect"])provider.on(event,changed);
      await check(id);
      const result=await exchangeHandoff({action:"return_take",wallet:grant.wallet,code:grant.code});
      await check(id);
      if(id!==version||typeof result.session!=="string"||!result.session||result.session.length>2048)throw Error("session");
      display(result);
      if(!eligible)throw Error("not approved");
      session=result.session;deadline=Math.min(Date.now()+1800000,result.expires_at);
      timer=setTimeout(expired,deadline-Date.now());
      void readSo();
    }catch{if(id===version)clear("没能恢复会员登录，请重新签名。");}
    finally{memberHandoffProgress(null);if(id===version){busy=false;render();}}
  }
  el("reviewLock").hidden = true;
  el("memberAccess").hidden = false;
  login.onclick = () => update(true);
  refresh.onclick = () => update(false);
  const widget = el("captcha");
  widget.className = "cf-turnstile";
  window.memberVerified = value => {
    if(mobile && (!mobileConnected || pendingMobileSign || session))return;
    token = value || "";
    render();
    if(mobile && token && !busy)void update(true);
  };
  window.memberExpired = () => { token = ""; render(); };
  Object.assign(widget.dataset, { sitekey:config.siteKey, callback:"memberVerified",
    expiredCallback:"memberExpired", errorCallback:"memberExpired", size:"flexible" });
  function loadCaptcha(){
    if(captchaLoading)return;
    captchaLoading=true;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.onerror = () => {
      captchaLoading=false;script.remove();
      // A failed third-party verification script must not destroy a server-restored session.
      if(!session){resetCaptcha();render();say("暂时无法加载人机验证，请检查网络后重试。");}
    };
    document.head.append(script);
  }
  render();
  // Existing one-time return grants are independently verified by the member API.
  // Don't start a new login CAPTCHA unless restoration fails or the user signs out.
  void restoreMember().finally(()=>{if(!mobile&&!session)loadCaptcha();});
})();



