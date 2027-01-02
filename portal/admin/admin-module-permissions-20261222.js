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
  function renderMemberAssets(article,result,applicant,chain){
        const expected=chain===56?[["SO",18],["BNB",18],["USDT",18],["USDC",18]]:[["ETH",18],["USDT",6],["USDC",6]];
        const ts=Date.parse(result?.checkedAt), values=result?.assets;
        if(result?.wallet!==applicant||result?.chain!==chain||!Number.isFinite(ts)||!Array.isArray(values)||values.length!==expected.length||
          values.some((v,i)=>v?.symbol!==expected[i][0]||v?.decimals!==expected[i][1]||(v.balanceRaw!==null&&(typeof v.balanceRaw!=="string"||!/^(0|[1-9][0-9]{0,77})$/.test(v.balanceRaw)))))throw new Error();
        const hasValues=values.some(v=>v.balanceRaw!==null);
        if(hasValues&&(typeof result.blockNumber!=="string"||!/^[0-9]{1,30}$/.test(result.blockNumber)||!/^0x[a-f0-9]{64}$/.test(result.blockHash)))throw new Error();
        const header=document.createElement("p"), balances=document.createElement("dl");
        header.textContent=(chain===56?"BNB Smart Chain":"以太坊")+" · "+(hasValues?"区块 "+result.blockNumber+" · ":"")+new Date(ts).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})+" 查询";
        for(const v of values){const name=document.createElement("dt"),amount=document.createElement("dd");name.textContent=v.symbol;
          if(v.balanceRaw===null)amount.textContent="查询失败，可重试";else{const raw=BigInt(v.balanceRaw),base=10n**BigInt(v.decimals),fraction=(raw%base).toString().padStart(v.decimals,"0").replace(/0+$/,"");amount.textContent=(raw/base).toLocaleString("zh-CN")+(fraction?"."+fraction:"");}
          balances.append(name,amount);
        }
        if(article.closest("details")?.open)article.replaceChildren(header,balances);
        return hasValues;
  }
  function showMembers(rows) {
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
        if(key==="邀请人钱包" && walletPattern.test(value) && adminScope?.assets===true){
          const notice=document.createElement("span"), button=document.createElement("button");
          notice.setAttribute("role","status");
          button.type="button";button.textContent="已发放，通知会员";button.hidden=true;
          dd.append(document.createElement("br"),notice,button);
          let loaded=false;
          const panel={notice,button};
          details.addEventListener("toggle",async()=>{
            if(!details.open||loaded)return;
            const e=epoch;
            for(let i=0;i<40 && busy;i++)await new Promise(r=>setTimeout(r,125));
            if(e!==epoch||!details.isConnected||!details.open)return;
            if(busy){notice.textContent="请稍后重新展开以查看奖励状态。";return;}
            notice.textContent="正在核对奖励状态…";
            loaded=await run("manual_reward_status",row,panel)===true;
          });
          button.onclick=()=>{
            if(busy||button.hidden||button.disabled)return;
            el("question").textContent="请确认：你已从自己的钱包向下方邀请人转出这笔 SO？本操作只登记并通知会员，不会转账。";
            el("identity").textContent=value;
            el("sign").onclick=async()=>{dialog.close();loaded=await run("manual_reward_notice",row,panel)===true;};
            dialog.showModal();
          };
        }
        list.append(dt,dd);
      }
      const balanceTitle=document.createElement("dt"), balance=document.createElement("dd"), readBalance=document.createElement("button");
      balanceTitle.textContent="SO 链上余额";
      balance.textContent="展开详情后自动读取";
      balance.setAttribute("role","status");
      readBalance.type="button";
      readBalance.textContent="重试读取 SO 余额";
      readBalance.hidden=true;
      let fetched=false, ticket=0;
      async function read({automatic=false}={}){
        const id=++ticket, activeEpoch=epoch;
        if(automatic)for(let i=0;busy&&i<20;i++){
          await new Promise(resolve=>setTimeout(resolve,100));
          if(id!==ticket||activeEpoch!==epoch||!details.isConnected||!details.open)return;
        }
        if(!details.isConnected||!details.open||activeEpoch!==epoch)return;
        if(busy){balance.textContent="后台正在处理其他操作，可稍后重试。";readBalance.hidden=false;return;}
        readBalance.disabled=true;balance.textContent="正在读取链上余额…";
        try{fetched=await run("member_so_balance",{wallet_address:row.wallet_address},balance)===true;}
        finally{readBalance.disabled=false;readBalance.hidden=fetched;}
      }
      details.addEventListener("toggle",()=>{
        if(!details.open){ticket++;return;}
        if(!fetched&&!readBalance.disabled)void read({automatic:true});
      });
      readBalance.onclick=()=>read();
      list.append(balanceTitle,balance);
      const assetPanel=document.createElement("section"), assetTitle=document.createElement("h4"), assetNote=document.createElement("p"), assetResult=document.createElement("div"), assetControls=document.createElement("div");
      assetPanel.className="member-public-assets";assetPanel.hidden=adminScope?.assets!==true||adminScope?.super_admin!==true;
      assetTitle.textContent="公开链上资产";
      assetNote.textContent="仅查询此会员绑定地址在所选网络的常用资产，不代表全部钱包资产，不含交易所账户。";
      assetResult.setAttribute("role","status");assetResult.style.overflowWrap="anywhere";
      const assetButtons=[];
      for(const [chain,title] of [[56,"查看 BNB 链资产"],[1,"查看以太坊资产"]]){
        const b=document.createElement("button");b.type="button";b.textContent=title;assetButtons.push(b);assetControls.append(b);
        b.onclick=async()=>{if(busy||adminScope?.assets!==true||adminScope?.super_admin!==true||!details.isConnected||!details.open)return;const active=epoch;assetButtons.forEach(x=>x.disabled=true);assetResult.textContent="正在读取公开链上余额…";
          try{await run("member_wallet_assets",{wallet_address:row.wallet_address,asset_chain:chain},assetResult);}
          finally{if(active===epoch)assetButtons.forEach(x=>x.disabled=false);}
        };
      }
      assetPanel.append(assetTitle,assetNote,assetControls,assetResult);
      details.addEventListener("toggle",()=>{if(!details.open)assetResult.textContent="";});
      details.append(label,list,readBalance,assetPanel); article.append(details); fragment.append(article);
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
  el("invite-copy")?.addEventListener("click",async () => {
    const value=el("invite-code").textContent;
    if(inviteResult.hidden || !value.startsWith(location.origin+"/register.html#invite="))return;
    try{await navigator.clipboard.writeText(value);say("邀请链接已复制。");}catch{say("复制失败，请选中上方链接复制。");}
  });
  let owner, provider, busy = false, epoch = 0, timer, adminSession, adminScope;
  const loginButton = el("admin-login-button");
  let feedTimer,feedAbort,feedVersion=0,feedItems=[],feedExpanded=false;
  const recentSection=el("admin-recent-feed"),recentList=el("admin-feed-list"),recentStatus=el("admin-feed-status"),recentCounts=el("admin-feed-counts"),recentMore=el("admin-feed-more");
  const feedLabels={members:"待审会员",exchange:"待兑付处理",products:"待审商品",mall:"商城待处理"};
  const feedTabs={members:"members",exchange:"payout",campaigns:"campaigns",tiers:"tiers",announcements:"announcements"};
  function feedNode(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
  function feedTime(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))throw Error("TIME");return new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(date);}
  function feedOpen(section){
    if(!adminSession||adminSession.expiresAt<=Date.now())return;
    if(section==="mall"||section==="products"){void openUnifiedShop(section==="mall"?"formal":"review");return;}
    const dest=feedTabs[section];if(dest)el("admin-tab-"+dest).click();
    if(section==="members")load.click();
  }
  function drawFeedItems(){
    const rows=feedItems.slice(0,feedExpanded?35:6).map(item=>{
      const row=feedNode("li");row.className="admin-feed-row";
      const head=feedNode("div");head.className="admin-feed-event";head.append(feedNode("strong",item.title));
      if(item.pending){const tag=feedNode("span","待处理");tag.className="admin-feed-pending";head.append(tag);}
      const meta=feedNode("time",feedTime(item.time));meta.dateTime=new Date(item.time).toISOString();meta.className="admin-feed-time";
      row.append(meta,head,feedNode("p",item.detail));
      if(item.pending){const go=feedNode("button","去处理");go.type="button";go.onclick=()=>feedOpen(item.section);row.append(go);}
      return row;
    });
    recentList.replaceChildren(...rows);
    if(!rows.length)recentList.append(feedNode("li","近30天暂无消息。"));
    recentMore.hidden=feedItems.length<=6;
    recentMore.textContent=feedExpanded?"收起消息":"查看更多（"+feedItems.length+"条）";
  }
  let rechargeReviewVersion=0,rechargeReviewPoll=0,rechargeReviewKey=null;
  function clearRechargeReview(){
    rechargeReviewVersion++;rechargeReviewPoll++;rechargeReviewKey=null;el("admin-recharge-review").hidden=true;el("admin-recharge-review-list").replaceChildren();el("admin-recharge-review-state").textContent="";
  }
  async function refreshRechargeReview(){
    const poll=++rechargeReviewPoll,current=epoch,session=adminSession,host=el("admin-recharge-review"),state=el("admin-recharge-review-state"),list=el("admin-recharge-review-list");
    const sessionAllowed=()=>current===epoch&&session===adminSession&&session?.expiresAt>Date.now()&&adminScope?.assets===true&&adminScope?.super_admin===true;
    const latest=()=>poll===rechargeReviewPoll&&sessionAllowed();
    if(!latest()){clearRechargeReview();return;}
    host.hidden=false;if(rechargeReviewKey===null)state.textContent="正在读取已核验充值…";
    try{
      const probe=await dailyPriceRequest("probe_status",{},"so_member_recharge_r2_admin").catch(()=>null);
      if(!latest())return;
      const pilot=await dailyPriceRequest("status",{},"so_member_recharge_r2_admin").catch(()=>null);
      if(!latest())return;
      const general=await dailyPriceRequest("status",{},"so_member_recharge_general_admin").catch(()=>null);
      if(!latest())return;
      const r=await dailyPriceRequest("read",{},"so_member_recharge_review");
      if(!latest())return;
      if(r?.status!=="ok"||!((r.review_only===true&&r.payout_enabled===false)||(r.review_only===false&&r.payout_enabled===true&&r.single_review===true))||!Array.isArray(r.pending)||r.pending.length>50||!Number.isSafeInteger(r.legacy_unverified_count)||r.legacy_unverified_count<0)throw Error("review");
      if(rechargeReviewKey!==null&&!general&&(!probe||!pilot))return; // partial read: preserve the last valid card
      const signature=JSON.stringify([probe?.probe_enabled===true,pilot?.phase,pilot?.order_id,pilot?.member,pilot?.order_state,pilot?.pay_hash,pilot?.payout_hash,pilot?.approval_hash,pilot?.batch_uuid,pilot?.payment_enabled,r.review_only,r.payout_enabled,r.single_review,r.legacy_unverified_count,r.pending,general]);
      if(signature===rechargeReviewKey)return; // identical poll: preserve inputs, actions, and focus
      const flow=await import("./review-flow.mjs?v=closed-recovery-20261226");if(!latest())return;
      const ready=r.review_only===false&&r.payout_enabled===true&&r.single_review===true,selected=new Set();
      flow.clearCompletedIntent(r,localStorage);
      const stages={awaiting_confirmation:"待管理员确认",awaiting_batch:"待批量结算",prepared:"已生成批次",approved:"已审核批次",completed:"已完成批次"};
      const amount=/^[0-9]{1,18}(\.[0-9]{1,18})?$/;
      for(const row of r.pending){
        if(!/^0x[a-f0-9]{40}$/.test(row.member_wallet)||!/^0x[a-f0-9]{64}$/.test(row.payment_hash)||!["USDT","USDC","BNB"].includes(row.asset)||![1,56].includes(row.chain_id)||!amount.test(row.pay_amount)||!amount.test(row.so_amount)||!Object.hasOwn(stages,row.settlement_stage)||!Number.isFinite(Date.parse(row.verified_at)))throw Error("row");
      }
      const render=++rechargeReviewVersion,allowed=()=>render===rechargeReviewVersion&&sessionAllowed();
      const draft=document.createDocumentFragment();
      if(probe?.probe_enabled===true){const card=document.createElement("article"),msg=document.createElement("p"),btn=document.createElement("button");btn.type="button";btn.textContent="无资金通信验证";card.append(btn,msg);draft.append(card);btn.onclick=async()=>{btn.disabled=true;try{const x=await dailyPriceRequest("probe",{},"so_member_recharge_r2_admin");if(allowed())msg.textContent=x?.status==="transport_verified_no_signing"?"双向通信验证成功；未签名、未转账。":"通信尚未通过。";}catch{if(allowed())msg.textContent="验证暂不可用。没有资金操作。";}finally{btn.disabled=false;}};}
      if(pilot&&window.SiduoR2Panels&&window.SiduoR2Wallet){try{const walletFlow=window.SiduoR2Wallet.flow({getWallet:()=>provider,sessionActive:allowed,storage:localStorage,locks:navigator.locks,confirmUser:(kind,fee)=>confirm("审核本单 10 SO。预计 Gas 上限："+fee+" BNB。钱包出现风险提示请取消。")});window.SiduoR2Panels.mountAdmin(draft,{status:pilot,flow:walletFlow,call:(op,data)=>dailyPriceRequest(op,data,"so_member_recharge_r2_admin"),alive:allowed})}catch{}}
      if(general&&window.SiduoGeneralPanels&&window.SiduoGeneralWallet){const gf=window.SiduoGeneralWallet.flow({getWallet:()=>provider,sessionActive:allowed,storage:localStorage,locks:navigator.locks,confirmUser:(kind,fee)=>confirm((kind==="funding"?"确认本笔已核验的长期储备额度，不会转出 SO。":"确认当前列明的批量充值订单。")+"预计 Gas 上限："+fee+" BNB；遇风险提示请取消。")});window.SiduoGeneralPanels.mountAdmin(draft,{status:general,flow:gf,call:(op,data)=>dailyPriceRequest(op,data,"so_member_recharge_general_admin"),alive:allowed});}
      for(const row of r.pending){
        const li=feedNode("li");li.className="admin-feed-row";
        li.append(feedNode("time",feedTime(row.verified_at)+"（北京时间）"),feedNode("strong",stages[row.settlement_stage]+" · 会员 "+row.member_wallet.slice(-4).toUpperCase()),feedNode("p","付款 "+row.pay_amount.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"")+" "+row.asset+" · 应到账 "+row.so_amount.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"")+" SO"),feedNode("p","会员钱包："+row.member_wallet));
        const link=feedNode("a","查看链上付款凭证");link.href=(row.chain_id===56?"https://bscscan.com/tx/":"https://etherscan.io/tx/")+row.payment_hash;link.target="_blank";link.rel="noopener noreferrer";li.append(link);
        if(ready&&flow.selectable(row)&&!general?.pending?.some(x=>x.order_id===row.id)){
          const label=feedNode("label"," 纳入本次审核");const check=feedNode("input");check.type="checkbox";check.onchange=()=>{if(check.checked)selected.add(row.id);else selected.delete(row.id);};label.prepend(check);li.append(label);
        }
        const button=feedNode("button","查看兑付管理");button.type="button";button.onclick=()=>el("admin-tab-payout").click();li.append(button);draft.append(li);
      }
      state.textContent="已核验待处理 "+r.pending.length+" 笔 · 未核验旧单 "+r.legacy_unverified_count+" 笔（不可自动发放）。"+(ready?"可选择订单，一次审核后由云端自动发放。":"当前为只读验收，正式结算未开启。");
      if(ready){
        const go=feedNode("button","审核并自动发放所选订单");go.type="button";go.className="primary";
        go.onclick=async()=>{
          if(!allowed()||go.disabled||!selected.size)return;go.disabled=true;
          const actor=owner,wallet=provider;const active=()=>current===epoch&&session===adminSession&&session?.expiresAt>Date.now()&&owner===actor&&provider===wallet&&adminScope?.assets===true&&adminScope?.super_admin===true;
          const review=flow.buildReviewFlow({request:dailyPriceRequest,read:()=>dailyPriceRequest("read",{},"so_member_recharge_review"),sessionActive:active,wallet,storage:localStorage,locks:navigator.locks,
          confirmRows:async rows=>window.confirm("确认审核以下已核验订单（不会立即转出链上资产）：\n"+rows.map(x=>x.member_wallet+" · "+x.so_amount+" SO").join("\n")),
          confirmExact:async(p,gas)=>window.confirm("请核对钱包签名：仅批准该批次，0 BNB 转账，Gas 上限 "+gas.toString()+" wei；不会授予其他链上资产的支出权限。云端收到链上批准后自动发放。")});
          const result=await review([...selected],r);
          if(active())state.textContent=result.status==="submitted"?"已提交链上单次审核，等待云端核验与发放；请勿重复操作。":result.status==="cancelled"?"已取消本次审核。":result.status==="previous_pending"||result.status==="uncertain"?"存在待核对批次，禁止新建重复批次。请等待链上核验。":"未发放："+result.status+"。请刷新核对。";
        };draft.append(go);
      }
      if(latest()){list.replaceChildren(draft);rechargeReviewKey=signature;}
    }catch(err){if(latest()){if([401,403].includes(err?.status)){clearRechargeReview();return;}if(rechargeReviewKey===null)state.textContent="暂时无法取得充值记录，请刷新；不要重复发放。";}}
  }
  el("admin-recharge-review-refresh").onclick=()=>void refreshRechargeReview();
  function clearAdminFeed(){
    clearRechargeReview();
    feedVersion++;clearInterval(feedTimer);feedTimer=undefined;feedAbort?.abort();feedAbort=undefined;
    feedItems=[];feedExpanded=false;recentList.replaceChildren();recentCounts.replaceChildren();recentStatus.textContent="";recentMore.hidden=true;recentSection.hidden=true;
  }
  async function refreshAdminFeed(){
    if(!adminSession||adminSession.expiresAt<=Date.now()||!owner||!provider||document.visibilityState==="hidden")return;
    void refreshRechargeReview();
    const v=++feedVersion,current=epoch,session=adminSession,actor=owner,wallet=provider;
    feedAbort?.abort();const controller=new AbortController();feedAbort=controller;
    const active=()=>v===feedVersion&&current===epoch&&adminSession===session&&owner===actor&&provider===wallet&&!controller.signal.aborted;
    recentStatus.textContent="正在更新消息…";
    const timerId=setTimeout(()=>controller.abort(),10000);
    try{
      const [accounts,chain]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);
      if(!active())return;if(accounts?.[0]?.toLowerCase()!==actor||chain!=="0x38"){clear("钱包已切换，请重新登录。");return;}
      const res=await fetch(config.endpoint+"/functions/v1/wallet-admin-feed",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json","x-siduo-admin-session":session.token},body:JSON.stringify({op:"recent"}),signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error"});
      if(!active())return;
      if(res.status===401||res.status===403){clear("管理员会话或权限已失效，请重新登录。");return;}
      if(!res.ok)throw Error("FEED_UNAVAILABLE");
      const result=(await res.json()).result;if(!active())return;
      if(!result||!Array.isArray(result.items)||result.items.length>35||!result.pending)throw Error("FEED_FORMAT");
      for(const item of result.items)if(typeof item.title!=="string"||typeof item.detail!=="string"||typeof item.pending!=="boolean"||!Object.hasOwn({...feedTabs,mall:1},item.section)||!Number.isFinite(Date.parse(item.time)))throw Error("FEED_FORMAT");
      const counts=Object.entries(feedLabels).map(([key,label])=>{const n=result.pending[key];if(!Number.isSafeInteger(n)||n<0)throw Error("FEED_COUNT");const btn=feedNode("button",label+" "+n);btn.type="button";if(n)btn.className="admin-feed-count-active";btn.onclick=()=>feedOpen(key);return btn;});
      recentCounts.replaceChildren(...counts);
      feedItems=result.items.slice().sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
      drawFeedItems();recentStatus.textContent="更新于 "+feedTime(new Date())+"（北京时间）";
    }catch(err){if(v===feedVersion&&current===epoch&&adminSession===session){recentStatus.textContent="暂未更新，点击刷新重试。"+(feedItems.length?"当前保留上次读取的消息。":"");}}
    finally{clearTimeout(timerId);if(feedAbort===controller)feedAbort=undefined;}
  }
  function startAdminFeed(){
    recentSection.hidden=false;
    if(!feedTimer)feedTimer=setInterval(()=>{if(!feedAbort)void refreshAdminFeed();},30000);
    void refreshAdminFeed();
  }
  el("admin-feed-refresh").onclick=()=>void refreshAdminFeed();
  recentMore.onclick=()=>{feedExpanded=!feedExpanded;drawFeedItems();};
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&adminSession&&!feedAbort)void refreshAdminFeed();});

  let optionalFeatureUI=null,guestReviewUI=null;
  function clearGuestReview(){guestReviewUI?.dispose();guestReviewUI=null;el("guest-review-host").replaceChildren();}
  function clearOptionalFeatures(){optionalFeatureUI?.dispose();optionalFeatureUI=null;el("feature-control-host").replaceChildren();}
  async function featureRequest(op,data={}){
    const current=epoch,actor=owner,wallet=provider,s=adminSession;
    if(!scopeCan("features")||!s||s.expiresAt<=Date.now()||!actor||!wallet)throw Error("DENIED");
    const check=async()=>{const [accounts,chain]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);if(current!==epoch||wallet!==provider||actor!==owner||s!==adminSession||s.expiresAt<=Date.now()||accounts?.[0]?.toLowerCase()!==actor||chain!=="0x38"||!scopeCan("features"))throw Error("SESSION");};
    await check();
    const guestOp=["guest_admin_list","guest_admin_review"].includes(op),route=guestOp?"wallet-guest-catalog":"wallet-feature-controls",operation=guestOp?op.slice(6):op;
    const res=await fetch(config.endpoint+"/functions/v1/"+route,{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({op:operation,session:s.token,...data}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
    const body=await res.json();await check();if(!res.ok)throw Error(body.error||"UNAVAILABLE");return body;
  }
  el("admin-tab-features").onclick=()=>{
    if(!adminSession||adminSession.expiresAt<=Date.now()||!scopeCan("features"))return;
    showSection("features");clearOptionalFeatures();
    const current=epoch,session=adminSession;
    optionalFeatureUI=window.SIDUOAdminFeatures?.mount({host:el("feature-control-host"),request:featureRequest,alive:()=>epoch===current&&adminSession===session&&session.expiresAt>Date.now()&&scopeCan("features")&&!el("admin-features").hidden});
  };
  el("admin-tab-guest-review").onclick=()=>{
    if(!adminSession||adminSession.expiresAt<=Date.now()||!scopeCan("guest-review"))return;
    showSection("guest-review");clearGuestReview();
    const current=epoch,session=adminSession;
    guestReviewUI=window.SIDUOAdminFeatures?.mountGuestReview({host:el("guest-review-host"),request:featureRequest,alive:()=>epoch===current&&adminSession===session&&session.expiresAt>Date.now()&&scopeCan("guest-review")&&!el("admin-guest-review").hidden});
  };
  function sessionLabels(active) {
    el("admin-login").hidden = active;
    el("admin-workspace").hidden = !active;
    el("admin-session").textContent = active ? "已登录。会员与商城后台可接续登录；退出、切换钱包或会话过期后需要重新登录。" : "首次操作需签名登录，之后无需反复签名。";
    for (const [button,signed,plain] of [
      [load,"签名查看待审核申请","查看待审核申请"],
      [issue,"签名生成邀请链接","生成邀请链接"],
      [ledger,"签名查看邀请码台账","查看邀请码台账"],
      [members,"签名查看会员详情","查看会员详情"],
    ]) button.textContent = active ? plain : signed;
  }
  function clear(message) {
    epoch++;
    clearTimeout(timer);
    for (const name of ["accountsChanged","chainChanged","disconnect"]) provider?.removeListener?.(name,changed);
    provider = owner = adminSession = adminScope = undefined;
    showShopSwitchStatus("");
    resetPermissions();
    clearAdminFeed();
    clearOptionalFeatures();
    clearGuestReview();
    clearTradeAdmin();
    clearTierAdmin();
    clearAnnouncements();
    campaignRequest++;
    clearCampaigns();
    price?.clear();
    el("wallet-stat-values").replaceChildren();
    el("wallet-stat-status").textContent="";
    clearOperations();
    showSection("members");
    exchange?.clear();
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
    busy = loginButton.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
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
    busy = loginButton.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = true;
    if (action === "invite_issue_3h") hideInvite();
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
      const isLedger=action==="invite_list" || action==="invite_revoke";
      const manual=action==="manual_reward_notice" || action==="manual_reward_status";
      if(manual && !walletPattern.test(row?.inviter_wallet ?? ""))throw new Error();
      if (action==="invite_revoke" && !/^[0-9a-f-]{36}$/.test(id)) throw new Error();
      const assetRead=action==="member_wallet_assets";
      if ((action === "member_so_balance"||assetRead) && (id !== null || !walletPattern.test(applicant ?? ""))) throw new Error();
      if(assetRead&&![1,56].includes(row?.asset_chain))throw new Error();
      if (action === "member_directory" && (id !== null || (applicant !== null && !walletPattern.test(applicant)))) throw new Error();
      if (!isLedger && action !== "member_so_balance" && !assetRead && action !== "member_directory" && action !== "queue" && action !== "invite_issue_3h" && (!/^[0-9a-f-]{36}$/.test(id) || !/^0x[a-f0-9]{40}$/.test(applicant))) throw new Error();
      let credentials;
      if (adminSession?.expiresAt > Date.now()) credentials = {session:adminSession.token,operation_nonce:crypto.randomUUID().replaceAll("-","")};
      else {
      if(action==="member_so_balance"||assetRead||manual){clear("请重新签名登录后再操作。");return;}
      const nonce = crypto.randomUUID().replaceAll("-",""), issued = new Date().toISOString();
      const message = [
        "SIDUO Member Review", "Site: "+location.origin, "Service: "+new URL(config.endpoint).origin,
        "Chain ID: 56", "Admin: "+owner, "Action: "+action,
        "Application: "+((isLedger ? null : id) ?? "-"), "Applicant: "+(applicant ?? "-"),
        ...(isLedger ? ["Invite ID: "+(id ?? "-")] : []),
        ...(action === "invite_issue_3h" ? ["Invite: one use, valid for 20 minutes"] : []),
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
        body:JSON.stringify({admin:owner,action,id,applicant,...credentials,...(manual?{recipient:row.inviter_wallet}:{}),...(assetRead?{asset_chain:row.asset_chain}:{})}),
        signal:AbortSignal.timeout(assetRead?30000:20000),redirect:"error",cache:"no-store",
      });
      if (!res.ok) throw Object.assign(new Error(), {status:res.status});
      const {result,session} = await res.json();
      await check();
      if (current !== epoch) return;
      adminSession = typeof session?.token === "string" && session.token.length <= 180 && Number.isFinite(session.expiresAt) && session.expiresAt > Date.now() ? session : undefined;
      if (!adminSession) { clear("未取得有效管理员会话，请重新登录。"); return; }
      if(assetRead){
        const hasValues=renderMemberAssets(article,result,applicant,row.asset_chain);
        say(hasValues?"已读取所选网络公开资产。":"暂时无法读取该网络资产，请稍后重试。");
      }
      else if (action === "member_so_balance") {
        const d=result?.balanceRaw, ts=Date.parse(result?.checkedAt);
        if(result?.wallet!==applicant||typeof d!=="string"||!/^(0|[1-9][0-9]{0,77})$/.test(d)||!Number.isFinite(ts))throw new Error();
        const base=10n**18n,raw=BigInt(d),fraction=(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
        article.textContent=(raw/base).toLocaleString("zh-CN")+(fraction?"."+fraction:"")+" SO（"+new Date(ts).toLocaleString("zh-CN")+" 查询）";
        say("已读取该会员钱包的 SO 余额。");
      }
      else if(manual){
        if(result?.recipient!==row.inviter_wallet || !["not_reported","reported","already_verified","campaign_managed"].includes(result?.state))throw new Error();
        article.button.hidden=true;
        if(result.state==="reported"&&!Number.isFinite(Date.parse(result.reportedAt)))throw new Error();
        article.notice.textContent=({reported:"历史登记通知（非链上到账证明） · "+(result.reportedAt?new Date(result.reportedAt).toLocaleString("zh-CN"):""),already_verified:"已有发放记录，无需重复登记",campaign_managed:"此笔奖励请到「推广活动」查看。",not_reported:"待独立核验。请勿手工转账或登记发放。" })[result.state];
        if(action==="manual_reward_notice")say(article.notice.textContent);
      }
      else if (action === "member_directory") showMembers(result);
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
        el("invite-code").textContent = location.origin+"/register.html#invite="+result.code;
        el("invite-expiry").textContent = "有效期至 " + expires.toLocaleString("zh-CN") + "，仅可用一次。请只发给指定申请人。";
        inviteResult.hidden = false;
        say("已生成一次性邀请链接。请复制并发给指定申请人。");
      }
      else {
        if (result.id !== id || result.status !== (action==="approve"?"approved":"rejected")) throw new Error();
        article.remove();
        say(action === "approve" ? "已通过申请。未发放 SO。" : "已拒绝申请。");
      }
      await syncAdminScope();if(current!==epoch)return;
      sessionLabels(true);
      if(adminScope.system)startAdminFeed();else clearAdminFeed();
      el("exit").hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => clear("会话已结束，请重新签名登录。"),adminSession ? Math.max(0,adminSession.expiresAt-Date.now()) : 300000);
      return true;
    } catch (e) {
      if (current !== epoch) return;
      if (e.status === 403 && adminScope && adminSession) say("当前管理员没有此项操作权限。请由超级管理员处理。");
      else if (e.status === 403) clear("当前钱包没有审核权限。");
      else if (e.status === 429) clear("请求太频繁，请稍后重试。");
      else if (e.status === 409) clear("申请状态已变化或签名已用过，请重新查询。");
      else if (e.status === 401) clear("会话或签名已失效，请重新签名登录。");
      else if (action==="member_wallet_assets") {
        article.textContent=e.status===404?"该钱包已不在通过审核的会员名单中。":"暂时无法读取链上资产，可重试。";
        say("未取得公开链上资产。");
      }
      else if (action==="member_so_balance") {
        article.textContent=e.status===404?"该钱包已不在通过审核的会员名单中。":"暂时无法读取链上余额，可重试。";
        say("未取得 SO 余额。");
      }
      else if(action==="manual_reward_status"||action==="manual_reward_notice"){
        article.button.hidden=true;
        article.notice.textContent=e.status===404?"未找到可登记的邀请关系。":"暂未确认登记结果，请收起后重新展开会员详情核对，不要重复转账。";
      }
      else if (e.code === 4001) clear("已取消签名。");
      else if (e.message === "wallet") clear("请检查钱包账户和 BNB Smart Chain 网络。");
      else clear("无法确认操作结果，请重新查询申请状态。");
    } finally {
      if (current === epoch) busy = loginButton.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
    }
  }
  loginButton.disabled = members.disabled = ledger.disabled = issue.disabled = load.disabled = false;
  loginButton.onclick = () => { if (!adminSession) return run("queue"); };
  issue.onclick = () => run("invite_issue_3h");
  load.onclick = () => run("queue");
  ledger.onclick = () => run("invite_list");
  const exchange=window.SiduoManualExchange?.mount(el("manual-exchange"),"admin",async(op,data)=>{
    const current=epoch;
    if(!adminSession||adminSession.expiresAt<=Date.now()||!owner)throw Object.assign(Error("login"),{status:401});
    const accountOK=async()=>{const [accounts,chain]=await Promise.all([provider.request({method:"eth_accounts"}),provider.request({method:"eth_chainId"})]);if(current!==epoch||accounts?.[0]?.toLowerCase()!==owner||chain!=="0x38")throw Error("wallet");};
    await accountOK();
    const res=await fetch(config.endpoint+"/functions/v1/wallet-admin",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
      body:JSON.stringify({action:"manual_exchange",admin:owner,session:adminSession.token,operation_nonce:crypto.randomUUID().replaceAll("-",""),op,data}),
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
    if(!res.ok)throw Object.assign(Error("exchange"),{status:res.status});
    const answer=await res.json();await accountOK();return answer.result;
  });
  async function dailyPriceRequest(op,parameters={},action="algorithm_reference_price"){
    const current=epoch, actor=owner, wallet=provider, session=adminSession;
    if(!session || session.expiresAt<=Date.now() || !actor || !wallet)throw Object.assign(Error("login"),{status:401});
    const validate=async()=>{
      const [accounts,chain]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);
      if(current!==epoch||wallet!==provider||actor!==owner||session!==adminSession||session.expiresAt<=Date.now()||
         accounts?.[0]?.toLowerCase()!==actor||chain!=="0x38")throw Object.assign(Error("login"),{status:401});
    };
    await validate();
    const res=await fetch(config.endpoint+"/functions/v1/wallet-admin",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
      body:JSON.stringify({action,admin:actor,session:session.token,operation_nonce:crypto.randomUUID().replaceAll("-",""),op,...parameters}),
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
    if(!res.ok)throw Object.assign(Error("price"),{status:res.status});
    const answer=await res.json();await validate();return answer.result;
  }
  const price=window.SiduoDailyPrice?.mount(el("admin-so-price"),{
    admin:true,read:()=>dailyPriceRequest("read"),
    publish:(settings,expectedVersion)=>dailyPriceRequest("publish",{settings,expectedVersion}),
  });
  let statRequest=0;
  async function refreshWalletStats(){
    const id=++statRequest, oldEpoch=epoch, out=el("wallet-stat-values"), status=el("wallet-stat-status");
    const active=()=>id===statRequest&&oldEpoch===epoch&&Boolean(adminSession);
    out.replaceChildren();status.textContent="正在读取钱包统计…";
    try {
      const counts=await dailyPriceRequest("read",{},"wallet_binding_stats");
      if(!active())return;
      const names=[["total","累计绑定"],["approved","审核通过"],["pending","待审核"],["rejected","未通过"],["today","今日新增"]];
      if(!counts||names.some(([key])=>!Number.isSafeInteger(counts[key])||counts[key]<0||counts[key]>counts.total))throw Error("stats");
      for(const [key,label] of names){
        const box=document.createElement("div"), dt=document.createElement("dt"), dd=document.createElement("dd");
        dt.textContent=label;dd.textContent=counts[key].toLocaleString("zh-CN");box.append(dt,dd);out.append(box);
      }
      status.textContent="";
    } catch (error) {if(active())status.textContent=error?.status===403?"当前钱包没有统计权限。":"暂时无法读取统计，请刷新重试。";}
  }
  el("wallet-stat-refresh").onclick=()=>void refreshWalletStats();
  let operationsSerial=0;
  const opsKeys=["today","total","approved","pending"];
  function clearOperations(){
    operationsSerial++;
    for(const k of opsKeys)el("ops-"+k).textContent="—";
    el("ops-business-state").textContent="待刷新。";
    el("ops-refresh").disabled=false;
  }
  async function refreshOperations(){
    if(!scopeCan("operations")||!adminSession||adminSession.expiresAt<=Date.now()||el("admin-operations").hidden||el("ops-refresh").disabled)return;
    const id=++operationsSerial,oldEpoch=epoch,session=adminSession;
    const active=()=>id===operationsSerial&&oldEpoch===epoch&&session===adminSession&&session.expiresAt>Date.now()&&scopeCan("operations")&&!el("admin-operations").hidden;
    el("ops-refresh").disabled=true;
    for(const k of opsKeys)el("ops-"+k).textContent="—";
    el("ops-business-state").textContent="正在读取已授权的会员统计…";
    try{
      const counts=await dailyPriceRequest("read",{},"wallet_binding_stats");
      if(!active())return;
      if(!counts||opsKeys.some(k=>!Number.isSafeInteger(counts[k])||counts[k]<0||counts[k]>counts.total))throw Error("stats");
      for(const k of opsKeys)el("ops-"+k).textContent=counts[k].toLocaleString("zh-CN");
      el("ops-business-state").textContent="更新于 "+feedTime(new Date())+"（北京时间；钱包地址去重，不代表真实人数）。";
    }catch(error){if(active())el("ops-business-state").textContent=error?.status===403?"当前管理员没有读取权限。":"暂时无法读取，点击刷新重试。";}
    finally{if(id===operationsSerial)el("ops-refresh").disabled=false;}
  }
  el("ops-refresh").onclick=()=>void refreshOperations();
  el("admin-tab-operations").onclick=()=>{
    if(!scopeCan("operations")||!adminSession||adminSession.expiresAt<=Date.now())return;
    showSection("operations");void refreshOperations();
  };

  el("admin-tab-wallet-stats").onclick=()=>{
    if(!adminSession||adminSession.expiresAt<=Date.now())return;
    if(el("wallet-stats").hidden){showSection("wallet-stats");void refreshWalletStats();}
  };
  
  let campaignRequest=0, campaignMutating=false;
  async function requestCampaign(op,data){
    const stamp=epoch, req=++campaignRequest;
    try {
      const result=await dailyPriceRequest(op,data?{data}:{},"reward_campaign");
      if(req!==campaignRequest||stamp!==epoch)return false;
      if(op==="list")renderCampaigns(result);
      return true;
    } catch(e) {
      if(req===campaignRequest&&stamp===epoch)campaignStatus.textContent=e.status===401?"请重新登录。":e.status===403?"当前管理员无操作权限。":e.status===409?"状态已变化、活动时间重叠或交易编号已使用，请刷新。":e.status===400?"请检查活动时间和金额。":"暂时无法确认结果，请先刷新，勿重复转账。";
      return false;
    }
  }
  const campaignForm=el("campaign-form"), campaignStatus=el("campaign-status");
  const campaignType={signup:"注册奖励",invite:"邀请奖励"};
  const timeCN=value=>value==="infinity"?"长期有效":new Date(value).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
  const cnToUTC=value=>value?new Date(value+":00+08:00").toISOString():null;
  const soAmount=value=>String(value).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
  function clearCampaigns(){
    campaignForm.reset();campaignForm.hidden=true;campaignStatus.textContent="";
    for(const key of ["campaign-list","campaign-entries"])el(key).replaceChildren();
  }
  function campaignLine(text){const p=document.createElement("p");p.textContent=text;return p;}
  function loadCampaigns(){return requestCampaign("list");}
  function buttonOf(label,handler){
    const button=document.createElement("button");button.type="button";button.textContent=label;button.onclick=handler;return button;
  }
  async function changeCampaign(op,campaign){
    if(campaignMutating)return false;
    campaignMutating=true;
    try{if(await requestCampaign(op,campaign)){
      const refreshed=await loadCampaigns();
      if(refreshed)campaignStatus.textContent=op==="report"?"已登记，会员可在消息中心查看。此操作没有转账或核验链上到账。":"活动已更新。";
      return true;
    }
    return false;
    } finally { campaignMutating=false; }
  }
  function renderCampaigns(data){
    if(!Array.isArray(data?.campaigns)||!Array.isArray(data?.entries))throw Error();
    campaignForm.hidden=data.role!=="super_admin";
    const rules=document.createDocumentFragment(), entries=document.createDocumentFragment();
    for(const c of data.campaigns){
      const closed=c.paused_at||Date.now()>=Date.parse(c.ends_at);
      const state=c.paused_at?"已暂停":closed?"已结束":Date.now()<Date.parse(c.starts_at)?"未开始":"进行中";
      const row=campaignLine(campaignType[c.kind]+" · "+c.title+" · "+soAmount(c.amount)+" SO · "+state+"（"+timeCN(c.starts_at)+" 至 "+timeCN(c.ends_at)+"）");
      if(!closed&&data.role==="super_admin")row.append(" ",buttonOf("暂停新增奖励",()=>{
        if(confirm("暂停后不再产生新奖励；已有待发记录保留。确认暂停？"))
          changeCampaign("pause",{id:c.id});
      }));
      rules.append(row);
    }
    for(const e of data.entries){
      const credited=e.credit_state==="granted_credit_only"&&Number.isFinite(Date.parse(e.credit_granted_at));
      const state=credited&&e.reported_at?"账务待复核，不重复发放":credited?"消费奖励额度已记账 · "+timeCN(e.credit_granted_at):e.reported_at?"管理员历史登记 "+timeCN(e.reported_at)+" · 交易编号 "+e.tx_hash:"待核对资格";
      const row=campaignLine(campaignType[e.kind]+" · "+soAmount(e.amount)+" SO · "+e.recipient+" · "+state);
      if(credited&&!e.reported_at)row.append(" · 不可兑换、提现或转让，不是链上转账。");
      if(!credited&&!e.reported_at)row.append(" · 新奖励符合条件后记入消费奖励额度；旧记录不自动补发。");
      entries.append(row);
    }
    el("campaign-list").replaceChildren(rules.childNodes.length?rules:campaignLine("暂无活动。"));
    el("campaign-entries").replaceChildren(entries.childNodes.length?entries:campaignLine("暂无奖励记录。"));
  }
  el("campaign-refresh").onclick=loadCampaigns;
  campaignForm.onsubmit=async ev=>{
    ev.preventDefault();
    try{
      const kind=el("campaign-kind").value,title=el("campaign-title").value.trim(),amount=el("campaign-amount").value.trim();
      const startsAt=cnToUTC(el("campaign-start").value),endsAt=el("campaign-longterm").checked?"infinity":cnToUTC(el("campaign-end").value);
      if(!title||!endsAt||!/^\d+(\.\d{1,18})?$/.test(amount))throw Error();
      if(confirm("发布"+campaignType[kind]+"活动，每位 "+amount+" SO 消费奖励额度，"+(endsAt==="infinity"?"长期有效、管理员可暂停":"按所选日期结束")+"？此操作不会转账。")&&
        await changeCampaign("create",{kind,title,amount,startsAt,endsAt}))campaignForm.reset();
    }catch{campaignStatus.textContent="请检查活动名称、金额和日期。";}
  };


  el("admin-tab-campaigns").onclick=()=>{if(adminSession?.expiresAt>Date.now()){showSection("campaigns");void loadCampaigns();}};

  let noticeJob=0,noticeBusy=false,noticeEdit=null;
  const noticeForm=el("announcement-form"), noticeOut=el("announcement-state");
  const resetAnnouncement=()=>{noticeEdit=null;noticeForm.reset();el("announcement-form-title").textContent="新建公告草稿";};
  function clearAnnouncements(){
    noticeJob++;noticeBusy=false;resetAnnouncement();noticeForm.hidden=true;noticeOut.textContent="";el("announcement-list").replaceChildren();
  }
  function renderAnnouncements(rows){
    if(!Array.isArray(rows)||rows.length>50)throw Error("announcements");
    noticeForm.hidden=false;
    const box=el("announcement-list");box.replaceChildren();
    if(!rows.length)box.textContent="还没有公告。";
    for(const item of rows){
      const row=document.createElement("article"),title=document.createElement("h3"),body=document.createElement("p"),buttons=document.createElement("div");
      title.textContent=item.title+" · "+({draft:"草稿",published:"已发布",archived:"已撤下"}[item.state]||"未知");
      body.textContent=item.content;body.style.whiteSpace="pre-wrap";buttons.className="row";
      const btn=(label,onClick)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=onClick;buttons.append(b);};
      const entry={id:item.id,revision:item.revision};
      if(item.state==="draft"){
        btn("编辑草稿",()=>{noticeEdit=entry;el("announcement-title").value=item.title;el("announcement-body").value=item.content;el("announcement-form-title").textContent="编辑草稿";el("announcement-title").focus();});
        btn("发布给会员",()=>{if(confirm("发布这条公告？通过审核的会员将在消息中心看到。"))void announcementChange("publish",entry);});
      }
      if(item.state==="draft"||item.state==="published"){
        btn(item.state==="published"?"撤下公告":"归档草稿",()=>{if(confirm("撤下或归档这条公告？会员将不再看到它。"))void announcementChange("archive",entry);});
      }
      row.append(title,body,buttons);box.append(row);
    }
  }
  async function announcementRead(){
    if(noticeBusy)return;
    const epochAtCall=epoch,token=++noticeJob;
    noticeOut.textContent="正在读取公告…";
    try{const rows=await dailyPriceRequest("list",{},"system_announcements");if(epochAtCall!==epoch||token!==noticeJob)return;renderAnnouncements(rows);noticeOut.textContent="";}
    catch(e){if(epochAtCall===epoch&&token===noticeJob)noticeOut.textContent=e.status===403?"仅超级管理员可管理公告。":"暂时无法读取公告，请重试。";}
  }
  async function announcementChange(op,data){
    if(noticeBusy)return;
    const start=epoch;noticeBusy=true;noticeJob++;
    try{
      await dailyPriceRequest(op,{data},"system_announcements");if(start!==epoch)return;
      resetAnnouncement();noticeBusy=false;await announcementRead();
      if(start===epoch&&!noticeOut.textContent)noticeOut.textContent={save:"草稿已保存，会员还看不到。",publish:"已发布到会员消息中心。",archive:"已撤下。"}[op];
    }catch(e){if(start===epoch)noticeOut.textContent=e.status===409?"公告已变更，请刷新后再操作。":e.status===403?"仅超级管理员可操作。":"操作未确认，请刷新核对。";}
    finally{if(start===epoch)noticeBusy=false;}
  }
  noticeForm.onsubmit=e=>{e.preventDefault();void announcementChange("save",{...(noticeEdit||{id:null,revision:null}),title:el("announcement-title").value.trim(),content:el("announcement-body").value.trim()});};
  el("announcement-cancel").onclick=resetAnnouncement;
  el("announcement-refresh").onclick=()=>void announcementRead();
  el("admin-tab-announcements").onclick=()=>{if(adminSession?.expiresAt>Date.now()){showSection("announcements");void announcementRead();}};


  let tierEpoch=0,tierBusy=false,tierEdit=null;
  const tierState=el("tier-admin-state"),tierForm=el("tier-form");
  const tierLine=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
  function clearTierEditor(){tierForm.reset();tierEdit=null;el("tier-form-title").textContent="新建等级";}
  function clearTierAdmin(){tierEpoch++;tierBusy=false;clearTierEditor();tierForm.hidden=true;tierState.textContent="";el("tier-options").replaceChildren();el("tier-queue").replaceChildren();}
  function renderTierAdmin(data){
    if(!Array.isArray(data?.tiers)||!Array.isArray(data?.pending))throw Error();
    tierForm.hidden=data.role!=="super_admin";
    const options=el("tier-options"),queue=el("tier-queue");
    options.replaceChildren();queue.replaceChildren();
    const btn=(parent,label,action)=>{const b=tierLine("button",label);b.type="button";b.onclick=action;parent.append(b);};
    if(!data.tiers.length)options.textContent="还没有配置等级。";
    for(const t of data.tiers){
      const panel=document.createElement("article");
      panel.append(tierLine("h3",t.name+" · "+(t.enabled?"开放申请":"未开放")),tierLine("p","条件："+t.requirements),tierLine("p","权益："+t.benefits));
      if(data.role==="super_admin"){
        btn(panel,"编辑",()=>{tierEdit={id:t.id,revision:t.revision};el("tier-name").value=t.name;el("tier-requirements").value=t.requirements;el("tier-benefits").value=t.benefits;el("tier-form-title").textContent="编辑等级";el("tier-name").focus();});
        btn(panel,t.enabled?"暂停申请":"开放申请",()=>{if(confirm(t.enabled?"暂停后不再接受新申请，已审核等级不受影响。确认暂停？":"公开这个等级及条件，允许会员提交申请？"))void tierMutate(t.enabled?"disable":"enable",{id:t.id,revision:t.revision});});
      }
      options.append(panel);
    }
    if(!data.pending.length)queue.textContent="暂无申请。";
    for(const r of data.pending){
      const panel=document.createElement("article");
      panel.append(tierLine("h3",r.tier_name),tierLine("p","申请钱包："+r.wallet),tierLine("p","申请时的条件："+r.requirements),tierLine("p","申请时的权益："+r.benefits));
      if(r.reviewable)btn(panel,"审核通过",()=>{if(confirm("确认该会员符合所列条件？通过后更新该会员的显示等级，不变更后台和商城权限。"))void tierMutate("approve",{id:r.id});});
      else panel.append(tierLine("p","该等级已暂停或条件已变更。请处理旧申请，再由会员按新条件选择。"));
      btn(panel,"拒绝申请",()=>{if(confirm("拒绝这份申请？会员原有等级不变。"))void tierMutate("reject",{id:r.id});});
      queue.append(panel);
    }
  }
  async function tierRead(){
    if(tierBusy)return;
    const stamp=epoch,seq=++tierEpoch;tierState.textContent="正在读取…";
    try{const data=await dailyPriceRequest("read",{},"member_tiers");if(stamp!==epoch||seq!==tierEpoch)return;renderTierAdmin(data);tierState.textContent="";}
    catch(e){if(stamp===epoch&&seq===tierEpoch)tierState.textContent=e.status===403?"没有权限。":"暂时无法读取，请刷新。";}
  }
  async function tierMutate(op,data){
    if(tierBusy)return;
    const stamp=epoch;tierBusy=true;tierEpoch++;
    try{await dailyPriceRequest(op,{data},"member_tiers");if(stamp!==epoch)return;clearTierEditor();tierBusy=false;await tierRead();if(stamp===epoch&&!tierState.textContent)tierState.textContent=op==="save"?"已保存，等级尚未开放申请。":"已更新。";}
    catch(e){if(stamp===epoch)tierState.textContent=e.status===403?"没有操作权限。":e.status===409?"名称已用或状态已变更，请刷新后再操作。":"未确认操作结果，请核对后重试。";}
    finally{if(stamp===epoch)tierBusy=false;}
  }
  tierForm.onsubmit=e=>{
    e.preventDefault();
    if(tierEdit&&!confirm("保存改动后需要重新开放申请，已经生效的会员等级不变。确认保存？"))return;
    void tierMutate("save",{...(tierEdit||{id:null,revision:null}),name:el("tier-name").value.trim(),requirements:el("tier-requirements").value.trim(),benefits:el("tier-benefits").value.trim()});
  };
  el("tier-refresh").onclick=()=>void tierRead();
  el("tier-cancel").onclick=clearTierEditor;
  el("admin-tab-tiers").onclick=()=>{if(adminSession?.expiresAt>Date.now()){showSection("tiers");void tierRead();}};

  // 交易贡献奖励：活动、登记、审核独立于商城结算和发放。
  let tradeVersion=0,tradeBusy=false,tradeReviewerAllowed=false;
  const tradeStatus=el("trade-admin-status"),tradeCampaigns=el("trade-campaign-list"),tradeEntries=el("trade-entry-list");
  const tradeOrderSelect=el("trade-order-select"),tradeOrder=el("trade-order-id");
  const tradeText=(tag,text)=>{const n=document.createElement(tag);n.textContent=String(text);return n;};
  const tradeTime=t=>new Date(t).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
  const tradeAmount=x=>String(x).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
  const tradeStates={pending:"待审核 · 尚未发放",approved:"审核通过 · 尚未发放",rejected:"未通过审核 · 不发放"};
  const tradeResult={closed:"正式订单奖励登记暂未开放；不会发放 SO。",independent_review_required:"必须由独立授权管理员核对双方身份及真实交易；不得审核自己或同一控制方的交易。",recorded:"奖励已登记，等待审核，未发放 SO。",already_processed:"该订单已处理，无需重复登记。",ineligible:"该订单不符合活动/结算条件。",no_campaign:"该订单不在有效活动范围内（历史订单不补发）。",pair_cap:"达到双方钱包交易频次上限。",zero_or_cap:"奖励为零或额度不足。",scheduled:"活动已按所设未来时间安排，未自动发放 SO。",paused:"活动已停止。",approved:"奖励审核通过，尚未发放。",rejected:"奖励未通过审核。"};
  function clearTradeAdmin(){
    tradeVersion++;tradeBusy=false;tradeReviewerAllowed=false;el("trade-campaign-form").hidden=false;el("trade-reconcile-form").hidden=false;tradeStatus.textContent="";tradeCampaigns.replaceChildren();tradeEntries.replaceChildren();
    tradeOrderSelect.replaceChildren(tradeText("option","选择近期已结算订单"));tradeOrderSelect.firstChild.value="";
    tradeOrder.value="";el("trade-campaign-form").reset();el("trade-reconcile-form").reset();
  }
  async function tradeAdminRequest(op,data={}){
    const current=epoch,actor=owner,wallet=provider,s=adminSession;
    if(!s||s.expiresAt<=Date.now()||!actor||!wallet)throw Object.assign(Error("SESSION"),{status:401});
    const check=async()=>{
      const [accounts,chain]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);
      if(current!==epoch||wallet!==provider||actor!==owner||s!==adminSession||s.expiresAt<=Date.now()||accounts?.[0]?.toLowerCase()!==actor||chain!=="0x38")throw Object.assign(Error("SESSION"),{status:401});
    };
    await check();
    const res=await fetch(config.endpoint+"/functions/v1/wallet-trade-rewards",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
      body:JSON.stringify({op,session:s.token,...data}),cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});
    const body=await res.json();await check();
    if(!res.ok)throw Object.assign(Error(body.error||"FAILED"),{status:res.status});return body;
  }
  function tradeButton(text,fn){const b=tradeText("button",text);b.type="button";b.onclick=fn;return b;}
  function drawTradeAdmin(data){
    if(!data||!Array.isArray(data.campaigns)||!Array.isArray(data.entries)||!Array.isArray(data.candidates)||data.payout_enabled!==false)throw Error("FORMAT");
    const reviewOnly=data.review_only===true;
    el("trade-campaign-form").hidden=reviewOnly;el("trade-reconcile-form").hidden=reviewOnly||data.candidate_status==="closed";
    const cRows=data.campaigns.map(c=>{
      const row=document.createElement("article");
      const state=c.paused_at?"已暂停":Date.parse(c.ends_at)<=Date.now()?"已结束":data.candidate_status==="closed"?"已排期 · 暂未开放":Date.parse(c.starts_at)>Date.now()?"待开始":data.candidate_status==="ok"?"登记中 · SO未发放":"待核验 · 暂不确认开放";
      row.append(tradeText("strong","活动 "+state),tradeText("p","北京时间 "+tradeTime(c.starts_at)+" 至 "+tradeTime(c.ends_at)),
        tradeText("p","每 100 USDT/USDC：买家 "+tradeAmount(c.buyer_per_100)+" SO · 卖家 "+tradeAmount(c.seller_per_100)+" SO"),
        tradeText("p","钱包日上限 "+tradeAmount(c.wallet_day_cap)+" SO · 活动总上限 "+tradeAmount(c.total_cap)+" SO"),
        tradeText("code",c.id));
      if(!c.paused_at&&Date.parse(c.ends_at)>Date.now())row.append(tradeButton("暂停活动",()=>{if(confirm("确认暂停活动？已登记记录保留，未结算订单将不再符合本活动。"))void tradeMutate("pause",{campaign:c.id});}));
      return row;
    });
    tradeCampaigns.replaceChildren(...(cRows.length?cRows:[tradeText("p","暂无已安排的活动。")]));
    const eRows=data.entries.map(x=>{
      const row=document.createElement("article");
      row.append(tradeText("strong",(x.side==="buyer"?"买家":"卖家")+" · "+tradeAmount(x.so_amount)+" SO · "+(tradeStates[x.status]||"未知状态")),
        tradeText("p","钱包："+x.wallet),tradeText("p","订单："+x.order_id),tradeText("p","北京时间 "+tradeTime(x.created_at)));
      if(x.source==="v3"){
        row.append(tradeText("p","真实结算："+tradeAmount(x.gross)+" "+x.asset));
        for(const [label,hash] of [["链上付款凭证",x.deposit_tx],["链上结算凭证",x.settlement_tx]]){
          if(typeof hash==="string"&&/^0x[a-f0-9]{64}$/.test(hash)){
            const link=tradeText("a",label);link.href="https://bscscan.com/tx/"+hash;link.target="_blank";link.rel="noopener noreferrer";row.append(link,document.createElement("br"));
          }
        }
      }
      if(x.status==="pending"&&x.source==="v3"&&data.candidate_status!=="closed"){
        row.append(tradeButton("核实后审核（不发币）",()=>{if(confirm("我已核实此订单实际成交、商品交付、买卖双方独立且非自交易/刷单，并且我与双方无共同控制关系。审核通过仅确认奖励资格，不会转账 SO。"))void tradeMutate("review",{order:x.order_id,side:x.side,decision:"approved",ownership_checked:true});}),
                   tradeButton("不通过",()=>{if(confirm("确认该奖励不通过？"))void tradeMutate("review",{order:x.order_id,side:x.side,decision:"rejected",ownership_checked:false});}));
      }return row;
    });
    tradeEntries.replaceChildren(...(eRows.length?eRows:[tradeText("p","暂无奖励记录。")]));
    const placeholder=tradeText("option","选择近期已结算订单（仍须校验）");placeholder.value="";
    const options=data.candidates.map(x=>{const o=tradeText("option",x.id+" · "+x.asset);o.value=x.id;return o;});
    tradeOrderSelect.replaceChildren(placeholder,...options);
    if(data.candidate_status==="closed")tradeStatus.textContent="正式订单奖励登记暂未开放；本页不会发放 SO。";
    else if(data.candidate_status==="review_only")tradeStatus.textContent="独立审核权限：仅可核查待审核的真实交易奖励，不可配置活动或发放。";
    else if(data.candidate_status!=="ok")tradeStatus.textContent="暂无法核验近期结算订单，请稍后刷新。";
  }
  async function readTradeAdmin({preserveStatus=false}={}){
    const v=++tradeVersion,current=epoch;
    if(!preserveStatus)tradeStatus.textContent="正在查询…";
    try{const d=await tradeAdminRequest("admin_read");if(v!==tradeVersion||current!==epoch)return;drawTradeAdmin(d.result);if(!preserveStatus&&d.result.candidate_status==="ok")tradeStatus.textContent="已更新。奖励记录不代表链上发放。";}
    catch(e){if(v===tradeVersion&&current===epoch){if(e.status===401){clear("管理员会话已结束，请重新登录。");return;}tradeCampaigns.replaceChildren();tradeEntries.replaceChildren();tradeStatus.textContent="查询失败，请刷新。";}}
  }
  async function tradeMutate(op,data){
    if(tradeBusy)return;tradeBusy=true;
    const current=epoch;
    tradeStatus.textContent="正在提交…";
    try{const res=await tradeAdminRequest(op,data);if(current!==epoch)return;tradeStatus.textContent=tradeResult[res.state]||"已处理。";await readTradeAdmin({preserveStatus:true});}
    catch(e){if(current===epoch){if(e.status===401){clear("管理员会话已结束，请重新登录。");return;}tradeStatus.textContent=e.status===409?"操作未接受（时间、额度、状态或权限不符合要求），请刷新。":"未确认结果，请先刷新，不要重复提交。";}}
    finally{if(current===epoch)tradeBusy=false;}
  }
  el("trade-admin-refresh").onclick=()=>{if(!tradeBusy)void readTradeAdmin();};
  tradeOrderSelect.onchange=()=>{if(tradeOrderSelect.value)tradeOrder.value=tradeOrderSelect.value;};
  el("trade-reconcile-form").onsubmit=e=>{e.preventDefault();const order=tradeOrder.value.trim().toLowerCase();if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(order)){tradeStatus.textContent="请填写完整订单 UUID。";return;}void tradeMutate("reconcile",{order});};
  el("trade-campaign-form").onsubmit=e=>{
    e.preventDefault();
    try{
      const dt=id=>{const v=el(id).value;if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))throw Error();const d=new Date(v+":00+08:00");return d.toISOString();};
      const data={starts_at:dt("trade-start"),ends_at:dt("trade-end"),buyer_per_100:el("trade-buyer-rate").value,seller_per_100:el("trade-seller-rate").value,wallet_day_cap:el("trade-day-cap").value,total_cap:el("trade-total-cap").value};
      if(Date.parse(data.starts_at)<=Date.now()||Date.parse(data.ends_at)<=Date.parse(data.starts_at)||!el("trade-campaign-form").checkValidity())throw Error();
      const decimal=x=>/^(0|[1-9]\d{0,9})(\.\d{1,8})?$/.test(x);
      if(!["buyer_per_100","seller_per_100","wallet_day_cap","total_cap"].every(k=>decimal(data[k]))||Number(data.buyer_per_100)+Number(data.seller_per_100)<=0)throw Error();
      if(confirm("明确安排此未来活动？每 100 USDT/USDC 买家 "+data.buyer_per_100+" SO、卖家 "+data.seller_per_100+" SO；历史订单不补发，仅登记待审核，不自动转 SO。"))void tradeMutate("create",data);
    }catch{tradeStatus.textContent="请填写有效的未来北京时间、奖励比例和金额上限。";}
  };
  el("admin-tab-trade-rewards").onclick=()=>{if(adminSession?.expiresAt>Date.now()){showSection("trade-rewards");void readTradeAdmin();}};


  const switchKey="siduo-admin-unified:member-admin", shopSwitchKey="siduo-admin-unified:shop-admin";
  const allowedSections=new Set(["members","payout","announcements","wallet-stats","trade-rewards","tiers","campaigns","so-price"]);
  let adminSwitchBusy=false;
  async function unifiedRequest(b){
    const res=await fetch(config.endpoint+"/functions/v1/wallet-admin-unified",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify(b),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Error("SWITCH"); return res.json();
  }
  // The server enforces the absolute expiry and one-time consumption. Local receipt time only limits transport.
  function validGrant(g,w,d){return g?.wallet===w&&g.destination===d&&/^[a-f0-9]{64}$/.test(g.code)&&Number.isSafeInteger(g.expiresAt)&&g.expiresAt>=1000000000000&&g.expiresAt<=9999999999999;}
  function freshLocalGrant(g){const t=Date.now();return g?.receivedAt===undefined?g.expiresAt>t-120000&&g.expiresAt<=t+180000:Number.isSafeInteger(g.receivedAt)&&g.receivedAt<=t&&t-g.receivedAt<60000;}
  function takeLocal(key,d){
    try{const raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);if(!raw)return null;const g=JSON.parse(raw);return walletPattern.test(g?.wallet??"")&&validGrant(g,g.wallet,d)&&freshLocalGrant(g)?g:null;}catch{return null;}
  }
  // Bound wallet reads: injected wallets may never resolve a request.
  async function unifiedWalletPair(wp){
    let timer;
    try{
      return await Promise.race([
        Promise.all([wp.request({method:"eth_accounts"}),wp.request({method:"eth_chainId"})]),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("WALLET_TIMEOUT")),5000);})
      ]);
    }finally{clearTimeout(timer);}
  }
  const shopSwitchStatus=document.createElement("p");
  shopSwitchStatus.id="admin-shop-switch-status";
  shopSwitchStatus.setAttribute("role","status");
  shopSwitchStatus.hidden=true;
  el("admin-open-shop").parentElement.after(shopSwitchStatus);
  function showShopSwitchStatus(message,fallback=false){
    shopSwitchStatus.replaceChildren(document.createTextNode(message));shopSwitchStatus.hidden=!message;
    if(fallback){
      const link=document.createElement("a");
      link.href="../shop/?platform-admin=1";
      link.textContent="直接进入商城管理并重新登录";
      shopSwitchStatus.append(document.createElement("br"),link);
    }
  }
  async function openUnifiedShop(view="review"){
    const current=epoch,s=adminSession,w=owner,wp=provider;
    if(adminSwitchBusy){showShopSwitchStatus("正在接续商城登录，请稍候。");return;}
    if(busy){showShopSwitchStatus("后台正在处理其他操作，请稍后再试。");return;}
    if(!s||s.expiresAt<=Date.now()||!wp||!w||!adminScope?.mall){showShopSwitchStatus("管理员会话或商城权限不足，请重新登录。");return;}
    adminSwitchBusy=true;el("admin-open-shop").disabled=true;showShopSwitchStatus("正在接续商城登录，请稍候。");
    let stage="wallet-before";
    try{
      const active=async()=>{const [a,c]=await unifiedWalletPair(wp);if(epoch!==current||provider!==wp||adminSession!==s||owner!==w||s.expiresAt<=Date.now()||a?.[0]?.toLowerCase()!==w||c!=="0x38")throw Error("WALLET_CHANGED");};
      await active();stage="issue";const g=await unifiedRequest({op:"issue",destination:"shop-admin",session:s.token});stage="wallet-after";await active();
      stage="grant";if(!validGrant(g,w,"shop-admin"))throw Error("GRANT_FORMAT");
      stage="storage";sessionStorage.setItem(shopSwitchKey,JSON.stringify({...g,receivedAt:Date.now()}));
      stage="navigate";location.assign("../shop/?platform-admin=1&module="+(view==="formal"?"formal":"review")+"&v=handoff-clock-20261223");
    }catch(error){
      if(epoch===current&&adminSession===s&&adminScope?.mall){
        const reason=error?.message==="WALLET_TIMEOUT"?"钱包响应超时":error?.message==="WALLET_CHANGED"?"钱包或会话已变更":error?.message==="GRANT_FORMAT"?"接续凭证格式异常":stage==="issue"?"接续接口暂不可用":stage==="storage"?"浏览器无法保存接续凭证":stage==="navigate"?"页面跳转未成功":"接续暂不可用";
        const message=reason+"，请重试或重新登录。";
        say(message);showShopSwitchStatus(message,true);
      }
    }
    finally{adminSwitchBusy=false;el("admin-open-shop").disabled=false;}
  }
  el("admin-open-shop").onclick=()=>void openUnifiedShop();
  async function restoreUnifiedAdmin(){
    const g=takeLocal(switchKey,"member-admin");if(!g||adminSession)return;
    const current=epoch,wp=window.ethereum;
    if(!wp?.request||!wp.on){say("请选择钱包并重新验证。");return;}
    adminSwitchBusy=true;try{
      const check=async()=>{const [a,c]=await unifiedWalletPair(wp);if(current!==epoch||window.ethereum!==wp||a?.[0]?.toLowerCase()!==g.wallet||c!=="0x38")throw Error("SWITCH");};
      await check();const x=await unifiedRequest({op:"take",destination:"member-admin",wallet:g.wallet,code:g.code});await check();
      if(x.wallet!==g.wallet||typeof x.session?.token!=="string"||!/^[a-z0-9_.-]{100,180}$/i.test(x.session.token)||!Number.isSafeInteger(x.session.expiresAt)||x.session.expiresAt<=Date.now() )throw Error("SWITCH");
      provider=wp;owner=g.wallet;adminSession={...x.session,expiresAt:Math.min(x.session.expiresAt,Date.now()+1800000)};for(const event of ["accountsChanged","chainChanged","disconnect"])wp.on(event,changed);
      // Actual existing authoritative queue RPC validates the new scoped session and renders.
      await run("queue");if(current===epoch&&adminSession&&allowedSections.has(g.section)&&scopeCan(g.section))el("admin-tab-"+g.section).click();
    }catch{if(current===epoch)clear("未能接续管理员登录，请重新签名。");}
    finally{adminSwitchBusy=false;}
  }


  let fundingSerial=0;
  async function readFundingClosed(){
    const serial=++fundingSerial,current=epoch,session=adminSession,host=el("admin-funding");
    const allowed=()=>serial===fundingSerial&&current===epoch&&session===adminSession&&session?.expiresAt>Date.now()&&adminScope?.assets===true&&adminScope?.super_admin===true&&!host.hidden;
    if(!allowed())return;
    const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
    host.replaceChildren(node("h2","SO 资金管理"),node("p","奖励池与兑付储备独立管理；当前为关闭只读版。"));
    const status=node("p","正在读取正式资金池状态…");status.setAttribute("role","status");host.append(status);
    try{
      const r=await dailyPriceRequest("read",{},"so_funding_status");if(!allowed())return;
      if(r?.status!=="ok"||r.closed!==true||!Array.isArray(r.pools)||r.pools.length!==2||!["reward","exchange"].every(k=>r.pools.some(p=>p.kind===k&&p.configured===false&&p.recharge_count===0&&p.balance_verified===false)))throw Error("CLOSED");
      const addr=/^0x[0-9a-f]{40}$/, hash=/^0x[0-9a-f]{64}$/;
      const verified=d=>d&&d.chain_id===56&&addr.test(d.contract)&&hash.test(d.tx_hash)&&addr.test(d.owner)&&addr.test(d.reviewer)&&d.verification==="dual_finalized"&&d.closed_at_observation===true&&d.so_raw_at_observation==="0"&&Number.isInteger(d.block)&&d.block>0&&Number.isFinite(Date.parse(d.observed_at))&&Number.isFinite(Date.parse(d.expires_at))&&d.max_job_so===10&&d.max_batch_so===20&&d.max_day_so===50&&d.max_lifetime_so===100;
      if(!r.pools.every(p=>verified(p.deployment))||new Set(r.pools.map(p=>p.deployment.contract)).size!==2)throw Error("UNVERIFIED");
      const time=t=>new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",dateStyle:"medium",timeStyle:"medium",hour12:false}).format(new Date(t));
      const registered=r.pools.every(p=>p.accounting_registered===true&&p.low_balance_so===10&&Number.isInteger(p.first_valid_block)&&p.first_valid_block>p.deployment.block);
      if(!registered&&r.pools.some(p=>p.accounting_registered===true))throw Error("REGISTRATION_MISMATCH");
      const b=r.batch_status, validCount=n=>Number.isSafeInteger(n)&&n>=0;
      const reward=b?.reward,exchange=b?.exchange;
      const batchValid=b?.mode==="closed_readonly"&&b.financial_actions_enabled===false&&Number.isFinite(Date.parse(b.as_of))&&reward&&exchange&&["received_candidates","prepared","approved","paid_items"].every(k=>validCount(reward[k]))&&["confirmed_unpaid","verified_unpaid","prepared","approved","paid_items"].every(k=>validCount(exchange[k]))&&exchange.verified_unpaid<=exchange.confirmed_unpaid;
      if(b!==undefined&&!batchValid)throw Error("BATCH_STATUS_MISMATCH");
      status.textContent=registered?"两套主网合约已完成内部账务登记，保持关闭；充值和自动结算尚未开放。下列余额为验收时快照，并非实时余额。":"两套主网合约已通过双节点部署核验。正式充值地址尚未配置；下列余额为验收时快照，并非实时余额。";
      for(const [kind,title,description] of [["reward","SO 奖励商户结算池","注册、邀请、交易贡献消费奖励的商户结算资金；会员奖励额度不直接兑换。"],["exchange","SO 兑换储备池","仅用于兑入 SO 的独立储备；非 USDT/USDC 兑出储备。"]]){
        const entry=r.pools.find(p=>p.kind===kind),d=entry.deployment;
        const article=node("article","");
        article.append(node("h3",title),node("p",description),node("p","部署状态：已核验 · 验收时关闭"),node("p","资金来源钱包尾号："+d.owner.slice(-4).toUpperCase()+" · 审核钱包尾号："+d.reviewer.slice(-4).toUpperCase()),node("p","主网合约地址（仅查验，非充值地址）："+d.contract),node("p","验收时余额：0 SO · "+time(d.observed_at)),node("p","单笔 ≤10 SO；单批 ≤20 SO；每日 ≤50 SO；总额 ≤100 SO"),node("p","合约有效期至："+time(d.expires_at)),node("p","正式收款地址：未配置 · 核验充值记录：0 笔"));
        if(registered)article.append(node("p","内部账务：已登记 · 低余额提示阈值 10 SO"),node("p","账务归属起始区块："+entry.first_valid_block+"（此前入账不自动认领）"));
        const link=node("a","查看部署凭证");link.href="https://bscscan.com/tx/"+d.tx_hash;link.target="_blank";link.rel="noopener noreferrer";article.append(link);host.append(article);
      }
      const batchPanel=node("section","");
      batchPanel.append(node("h3","批量审核与结算 · 正式账务"));
      if(batchValid){
        batchPanel.append(node("p","已接入只读账务；审核、签名和发放仍关闭。"+time(b.as_of)),node("p","奖励商户：交付候选 "+reward.received_candidates+" · 待审 "+reward.prepared+" · 已审 "+reward.approved+" · 已发放 "+reward.paid_items),node("p","SO 兑入：到账已核验未结算 "+exchange.verified_unpaid+" · 未核验旧单 "+(exchange.confirmed_unpaid-exchange.verified_unpaid)+" · 待审 "+exchange.prepared+" · 已审 "+exchange.approved+" · 已发放 "+exchange.paid_items),node("p","关闭期间可执行批次：0。已核验候选不等于可发放，需资金、规则与正式授权。"));
      }else batchPanel.append(node("p","批量账务暂未接入，审核与发放关闭。"));
      host.append(batchPanel);
      if(registered&&batchValid){
        const panel=node("section","");
        panel.append(node("h3","充值凭证核验（只读）"),node("p","仅查询已存在的链上凭证，不会发起转账、登记余额或开启资金池。没有凭证时请勿为了测试而转账。"));
        const select=node("select","");select.setAttribute("aria-label","资金用途");
        for(const [value,label] of [["reward","SO 奖励商户结算池"],["exchange","SO 兑换储备池"]]){const opt=node("option",label);opt.value=value;select.append(opt);}
        select.value="reward";
        const amount=node("input","");amount.type="text";amount.inputMode="decimal";amount.placeholder="凭证金额（SO）";amount.setAttribute("aria-label","凭证金额（SO）");
        const hash=node("input","");hash.type="text";hash.placeholder="0x 开头的交易哈希";hash.autocapitalize="none";hash.spellcheck=false;hash.setAttribute("aria-label","交易哈希");
        const check=node("button","核验已存在的凭证");check.type="button";
        const outcome=node("p","");outcome.setAttribute("role","status");
        let generation=0;
        const changed=()=>{generation++;check.disabled=false;outcome.textContent="";};
        select.onchange=amount.oninput=hash.oninput=changed;
        check.onclick=async()=>{
          if(!allowed()||check.disabled)return;
          const selected=select.value,h=hash.value.trim().toLowerCase(),a=amount.value.trim();
          if(!["reward","exchange"].includes(selected)||!/^0x[a-f0-9]{64}$/.test(h)||!/^(0|[1-9][0-9]{0,2})(\.[0-9]{1,18})?$/.test(a)){outcome.textContent="请填写完整交易哈希与准确 SO 金额。";return;}
          const [whole,fraction=""]=a.split(".");const raw=(BigInt(whole)*10n**18n+BigInt(fraction.padEnd(18,"0"))).toString();
          if(BigInt(raw)<=0n||BigInt(raw)>100n*10n**18n){outcome.textContent="核验范围为大于 0 且不超过 100 SO。";return;}
          const id=++generation;check.disabled=true;outcome.textContent="正在核对两套独立节点，请稍候…";
          try{
            const x=await dailyPriceRequest(undefined,{data:{kind:selected,tx_hash:h,amount_raw:raw}},"so_recharge_preview");
            if(!allowed()||id!==generation)return;
            const proof=x?.proof;
            if(x?.status==="verified_preview"&&x.authorized===false&&x.recording_enabled===false&&x.financial_actions_enabled===false&&proof?.kind===selected&&proof.tx_hash===h&&proof.amount_raw===raw&&proof.chain===56&&typeof proof.block_number==="string"&&/^[1-9][0-9]*$/.test(proof.block_number)){
              outcome.textContent="双节点凭证一致，区块 "+proof.block_number+"。仅核验，尚未登记或结算。";
            }else outcome.textContent="凭证未能核验或资金池状态不一致；不要重复转账。";
          }catch{if(allowed()&&id===generation)outcome.textContent="核验暂不可用，请勿重复转账。";}
          finally{if(allowed()&&id===generation)check.disabled=false;}
        };
        panel.append(select,amount,hash,check,outcome);host.append(panel);
      }
      host.append(node("p","只读验收记录。尚未开放充值、转账、提现或自动发放；请勿向上述合约转账。"));
    }catch(e){if(allowed())status.textContent="暂时无法确认资金池状态；请勿转账。";}
    if(allowed()){const refresh=node("button","刷新资金池状态");refresh.type="button";refresh.onclick=readFundingClosed;host.append(refresh);}
  }
  el("admin-tab-funding").onclick=()=>{
    if(!scopeCan("funding")||!adminSession||adminSession.expiresAt<=Date.now())return;
    showSection("funding");void readFundingClosed();
  };

  const mobileMenu=el("admin-mobile-menu"),mobileCurrent=el("admin-mobile-current");
  function setAdminMobileMenu(open,selected){
    el("admin-workspace").dataset.adminMenu=open?"open":"closed";
    mobileMenu.setAttribute("aria-expanded",String(open));
    mobileMenu.textContent=open?"收起菜单":"☰ 后台菜单";
    if(selected)mobileCurrent.textContent=el("admin-tab-"+selected)?.textContent||"管理工作台";
  }
  mobileMenu.onclick=()=>setAdminMobileMenu(el("admin-workspace").dataset.adminMenu!=="open");
  setAdminMobileMenu(false,"members");
  const sections={"guest-review":"admin-guest-review",features:"admin-features",operations:"admin-operations",funding:"admin-funding",permissions:"admin-permissions","trade-rewards":"admin-trade-rewards",tiers:"admin-tiers",announcements:"admin-announcements",campaigns:"admin-campaigns",members:"admin-member-section",payout:"manual-exchange","so-price":"admin-so-price","wallet-stats":"wallet-stats"};
  function showSection(selected){
    if((selected==="operations"||selected==="features"||selected==="guest-review"||adminScope)&&!scopeCan(selected))selected="none";
    if(selected!=="features")clearOptionalFeatures();
    if(selected!=="guest-review")clearGuestReview();
    if(selected!=="operations")clearOperations();
    if(selected!=="funding"){fundingSerial++;el("admin-funding").replaceChildren();}
    for(const [key,panel] of Object.entries(sections)){
      el(panel).hidden=key!==selected;
      el("admin-tab-"+key).setAttribute("aria-pressed",String(key===selected));
    }
    setAdminMobileMenu(false,selected);
  }
  el("admin-tab-members").onclick=()=>showSection("members");
  el("admin-tab-so-price").onclick=()=>{
    if(!adminSession||adminSession.expiresAt<=Date.now())return;
    if(el("admin-so-price").hidden){showSection("so-price");void price?.load();}
  };
  el("admin-tab-payout").onclick=()=>{
    if(!adminSession || adminSession.expiresAt<=Date.now())return;
    if(el("manual-exchange").hidden){
      showSection("payout");
      if(!exchange?.loaded?.())void exchange?.refresh();
    }
  };

  const permissionHost=el("permission-list"),permissionStatus=el("permission-status"),permissionAudit=el("permission-audit");
  let permissionRows=[],permissionBusy=false,permissionVersion=0;
  function scopeCan(section){
    if(section==="features"||section==="guest-review")return adminScope?.super_admin===true&&adminScope?.system===true;
    if(section==="operations")return adminScope?.super_admin===true&&adminScope?.system===true&&adminScope?.members===true;
    if(section==="funding")return adminScope?.assets===true&&adminScope?.super_admin===true;
    if(!adminScope)return true;
    if(["members","tiers","wallet-stats"].includes(section))return adminScope.members;
    if(section==="trade-rewards")return adminScope.assets||tradeReviewerAllowed;
    if(["payout","so-price","campaigns"].includes(section))return adminScope.assets;
    if(["announcements","permissions"].includes(section))return adminScope.system;
    return section==="none";
  }
  async function permissionApi(body){
    const s=adminSession,v=epoch;if(!s||s.expiresAt<=Date.now()||!owner)throw Error("SESSION");
    const res=await fetch(config.endpoint+"/functions/v1/wallet-admin-permissions",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({...body,scope:"member-admin",session:s.token}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(v!==epoch||adminSession!==s||s.expiresAt<=Date.now())throw Error("STALE");
    if(!res.ok)throw Error("DENIED");return res.json();
  }
  async function syncAdminScope(){
    const current=epoch,actor=owner,wallet=provider,s=adminSession;
    const [me,accounts,chain]=await Promise.all([permissionApi({op:"me"}),wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);
    if(current!==epoch||actor!==owner||wallet!==provider||s!==adminSession||accounts?.[0]?.toLowerCase()!==actor||chain!=="0x38")throw Error("wallet");
    const p=me.result;
    if(!p||p.wallet!==actor||!["members","mall","assets","system","super_admin"].every(k=>typeof p[k]==="boolean")||!(p.members||p.mall||p.system))throw Error("SCOPE");
    adminScope=p;
    tradeReviewerAllowed=false;
    if(!p.assets){
      try{
        const r=await tradeAdminRequest("admin_read");
        if(current!==epoch||actor!==owner||s!==adminSession)throw Error("wallet");
        tradeReviewerAllowed=r?.result?.review_only===true&&r?.result?.payout_enabled===false;
      }catch{tradeReviewerAllowed=false;}
    }
    if(current!==epoch||actor!==owner||s!==adminSession)throw Error("wallet");
    for(const panel of document.querySelectorAll(".member-public-assets")){
      panel.hidden=!p.assets||!p.super_admin;
      if(panel.hidden){const result=panel.querySelector("[role=status]");if(result)result.replaceChildren();}
    }
    for(const key of Object.keys(sections))el("admin-tab-"+key).hidden=!scopeCan(key);
    el("admin-open-shop").hidden=!p.mall;
    for(const area of document.querySelectorAll(".unified-area"))area.hidden=[...area.querySelectorAll("button")].every(b=>b.hidden);
    if(!p.members&&!p.system)showSection("none");else {const shown=Object.entries(sections).find(([key,panel])=>!el(panel).hidden)?.[0];if(shown&&!scopeCan(shown))showSection(p.members?"members":"none");}
    const label=p.super_admin?"超级管理员":p.members&&p.mall?"会员与商城管理员":p.members?"会员管理员":"商城管理员";
    el("admin-scope-label").textContent="当前权限："+label;
  }
  function resetPermissions(){
    permissionVersion++;permissionBusy=false;permissionRows=[];permissionHost.replaceChildren();permissionAudit.replaceChildren();permissionStatus.textContent="";
    el("permission-form").reset();el("permission-wallet").readOnly=false;
    el("admin-scope-label").textContent="";
    for(const area of document.querySelectorAll(".unified-area"))area.hidden=false;
    for(const b of document.querySelectorAll(".unified-area button"))b.hidden=false;
    el("admin-tab-operations").hidden=true;el("admin-operations").hidden=true;clearOperations();
    fundingSerial++;el("admin-tab-funding").hidden=true;el("admin-funding").hidden=true;el("admin-funding").replaceChildren();
  }
  function permissionNode(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
  function permissionSelect(row){el("permission-wallet").value=row.wallet;el("permission-members").checked=row.members;el("permission-mall").checked=row.mall;permissionStatus.textContent="编辑 "+row.wallet.slice(-4)+" 的普通管理员权限"; }
  async function readPermissions(){
    if(!adminScope?.system)return;const v=++permissionVersion;
    permissionStatus.textContent="正在读取管理员名单…";
    try{const x=(await permissionApi({op:"list"})).result;if(v!==permissionVersion||!adminScope?.system)return;if(!Array.isArray(x?.admins)||!Array.isArray(x.audit))throw Error("FORMAT");
      permissionRows=x.admins;permissionHost.replaceChildren();permissionAudit.replaceChildren();
      for(const row of permissionRows){
       if(!walletPattern.test(row.wallet)||!["admin","super_admin"].includes(row.role)||!Number.isSafeInteger(row.revision)||typeof row.is_active!=="boolean")throw Error("FORMAT");
       const card=permissionNode("article",row.role==="super_admin"?"超级管理员 · 不可通过本页更改":(row.is_active?"普通管理员 · 已启用":"普通管理员 · 已停用"));
       card.append(permissionNode("code",row.wallet),permissionNode("p",row.role==="super_admin"?"全部模块":([row.members?"会员管理":"",row.mall?"商城管理":""].filter(Boolean).join("、")||"未分配权限")));
       if(row.role==="admin"){
        const edit=permissionNode("button",row.is_active?"编辑权限":"重新启用");edit.type="button";edit.onclick=()=>permissionSelect(row);card.append(edit);
        if(row.is_active){const d=permissionNode("button","停用管理员");d.type="button";d.onclick=()=>{if(confirm("停用 "+row.wallet+" 的全部普通管理员权限？"))void mutatePermissions("disable",row.wallet,row.members,row.mall,row.revision);};card.append(d);}
       }
       permissionHost.append(card);
      }
      for(const item of x.audit){const dt=new Date(item.at);if(Number.isFinite(dt.getTime()))permissionAudit.append(permissionNode("li",dt.toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})+" · "+(item.op==="disable"?"停用":"保存权限")+" · "+item.target.slice(-4)+" · 操作者 "+item.actor.slice(-4)));}
      if(!x.audit.length)permissionAudit.append(permissionNode("li","暂无权限变更记录。"));permissionStatus.textContent="已更新管理员名单。";
    }catch{if(v===permissionVersion){permissionRows=[];permissionHost.replaceChildren();permissionAudit.replaceChildren();permissionStatus.textContent="暂时无法读取权限，请重新登录或刷新。";}}
  }
  async function mutatePermissions(op,target,members,mall,revision){
    if(!adminScope?.system||permissionBusy)return;
    permissionBusy=true;try{const r=await permissionApi({op,target,members,mall,revision,request:crypto.randomUUID()});if(!["saved","disabled","already_recorded"].includes(r.state))throw Error("CHANGE");await readPermissions();el("permission-form").reset();permissionStatus.textContent="管理员权限已更新。";}
    catch{permissionStatus.textContent="操作未确认，请刷新名单后重试。";}finally{permissionBusy=false;}
  }
  el("permission-form").onsubmit=event=>{
    event.preventDefault();if(!adminScope?.system)return;const target=el("permission-wallet").value.trim().toLowerCase(),m=el("permission-members").checked,s=el("permission-mall").checked;
    if(!walletPattern.test(target)||(!m&&!s)){permissionStatus.textContent="请填写合法钱包地址，并至少选择一个权限。";return;}
    const row=permissionRows.find(x=>x.wallet===target);if(row?.role==="super_admin"){permissionStatus.textContent="超级管理员不可通过本页更改。";return;}
    if(confirm("确认给 "+target+" 分配："+[m?"会员管理":"",s?"商城管理":""].filter(Boolean).join("、")+"？不会获得资金或系统权限。"))void mutatePermissions("save",target,m,s,row?.revision??0);
  };
  el("permission-clear").onclick=()=>el("permission-form").reset();
  el("permission-refresh").onclick=()=>void readPermissions();
  el("admin-tab-permissions").onclick=()=>{if(adminScope?.system){showSection("permissions");void readPermissions();}};

  sessionLabels(false);
  say("请使用已授权的管理员钱包。");
  void restoreUnifiedAdmin();
})();


