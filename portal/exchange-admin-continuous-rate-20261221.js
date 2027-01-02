(() => {
 "use strict";
 const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const states={requested:"待管理员报价",quoted:"待会员付款",review:"待核对来款",confirmed:"待安全兑付 / 独立复核",sent:"历史发放登记",cancelled:"已取消"};
 const chains={"1":"以太坊主网（ERC‑20）","10":"OP Mainnet 主网","25":"Cronos 主网","50":"XDC 主网","56":"BNB Smart Chain 主网（BEP‑20）","130":"Unichain 主网","137":"Polygon PoS 主网","143":"Monad 主网","146":"Sonic 主网","196":"X Layer 主网","324":"ZKsync Era 主网","480":"World Chain 主网","999":"HyperEVM 主网","1329":"Sei 主网","2222":"Kava EVM 主网","2818":"Morph 主网","8217":"Kaia 主网","8453":"Base 主网","42161":"Arbitrum One 主网","42220":"Celo 主网","43114":"Avalanche C-Chain 主网","57073":"Ink 主网","59144":"Linea 主网"};
 const chainTokens={"1":{"USDT":"0xdac17f958d2ee523a2206206994597c13d831ec7","USDC":"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"},"10":{"USDC":"0x0b2c639c533813f4aa9d7837caf62653d097ff85"},"25":{"USDC":"0x3d7f2c478aafdb65542bcb44bceec05849999d2d"},"50":{"USDC":"0xfa2958cb79b0491cc627c1557f441ef849ca8eb1"},"130":{"USDC":"0x078d782b760474a361dda0af3839290b0ef57ad6"},"137":{"USDC":"0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"},"143":{"USDC":"0x754704bc059f8c67012fed69bc8a327a5aafb603"},"146":{"USDC":"0x29219dd400f2bf60e5a23d13be72b486d4038894"},"196":{"USDC":"0xb6ceceab302e2e4948951ee7843fc24e92933061"},"324":{"USDC":"0x1d17cbcf0d6d143135ae902365d2e5e2a16538d4"},"480":{"USDC":"0x79a02482a880bce3f13e09da970dc34db4cd24d1"},"999":{"USDC":"0xb88339cb7199b77e23db6e890353e22632ba630f"},"1329":{"USDC":"0xe15fc38f6d8c56af07bbcbe3baf5708a2bf42392"},"2222":{"USDT":"0x919c1c267bc06a7039e03fcc2ef738525769109c"},"2818":{"USDC":"0xcfb1186f4e93d60e60a8bdd997427d1f33bc372b"},"8217":{"USDT":"0xd077a400968890eacc75cdc901f0356c943e4fdb"},"8453":{"USDC":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"},"42161":{"USDC":"0xaf88d065e77c8cc2239327c5edb3a432268e5831"},"42220":{"USDT":"0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e","USDC":"0xceba9300f2b948710d2653dd7b07f33a8b32118c"},"43114":{"USDT":"0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7","USDC":"0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e"},"57073":{"USDC":"0x2d270e6886d130d724215a266106e6832161eaed"},"59144":{"USDC":"0x176211869ca2b568f2a7d4ee941e073a821ee1ff"}};
 const bscTokens=Object.freeze({"USDT":"0x55d398326f99059ff775485246999027b3197955","USDC":"0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"});
 const addr=/^0x[0-9a-f]{40}$/i, hash=/^0x[0-9a-f]{64}$/i, amt=/^\d{1,18}(\.\d{1,18})?$/;
 const mount=(root,mode,request,notifications)=>{
  if(!root)return {clear(){},refresh(){}};
  const admin=mode==="admin", summary=node("p"), items=node("div"), controls=node("div");
  const quoting=node("section"),receiving=node("section"),tabs=node("div");
  let generation=0,loaded=false,focusRequest=0,pendingOnly=false,orderCards=[],filterStatus=null,pendingButton=null,allButton=null;
  const isPending=o=>["review","confirmed"].includes(o.state);
  const applyOrderFilter=()=>{if(!admin)return;const pending=orderCards.filter(x=>x.pending).length;for(const x of orderCards)x.card.hidden=pendingOnly&&!x.pending;if(pendingButton){pendingButton.textContent="待兑付处理 "+pending;pendingButton.setAttribute("aria-pressed",String(pendingOnly));}if(allButton){allButton.textContent="全部订单 "+orderCards.length;allButton.setAttribute("aria-pressed",String(!pendingOnly));}if(filterStatus)filterStatus.textContent=pendingOnly?(pending?"仅显示待核验来款及待兑付/复核订单。":"目前没有待兑付处理订单。"):"显示全部订单（含历史记录、待报价及未付款）。";};
  const panes=[["兑付订单",items],["收款地址",receiving],["兑付报价",quoting]],tabButtons=[];
  const select=key=>{
   panes.forEach(([label,pane],i)=>{
    pane.hidden=i!==key;
    tabButtons[i]?.setAttribute("aria-pressed",String(i===key));
   });
  };
  if(admin){
   tabs.className="payout-sections";tabs.setAttribute("role","group");tabs.setAttribute("aria-label","兑付管理功能");
   panes.forEach(([label,pane],i)=>{
    pane.id="payout-pane-"+i;pane.className="payout-panel";pane.setAttribute("aria-label",label);
    const tab=node("button",label);tab.type="button";tab.setAttribute("aria-controls",pane.id);
    tab.onclick=()=>select(i);tabButtons.push(tab);tabs.append(tab);
   });
   select(0);
  }
  const clearPanels=()=>{orderCards=[];filterStatus=null;pendingButton=null;allButton=null;items.replaceChildren();controls.replaceChildren();quoting.replaceChildren();receiving.replaceChildren();};
  const clear=()=>{generation++;focusRequest++;pendingOnly=false;loaded=false;clearPanels();summary.textContent="";notifications?.replaceChildren();if(admin)select(0);};
  const button=(text,fn,parent)=>{const b=node("button",text);b.type="button";parent.append(b);b.onclick=async()=>{const g=generation;b.disabled=true;try{await fn(g);}catch(e){if(g===generation)summary.textContent=e.status===403?"当前钱包没有这项权限。":e.status===409?"订单状态已变化、通道关闭或交易已登记。请刷新核对，不要重复转账。":"未能确认结果，请刷新核对，不要重复转账。";}finally{b.disabled=false;}};return b;};
  const input=(form,label,value="",validator=null)=>{
   const l=node("label",label+" "),i=node("input");i.value=value;l.append(i);form.append(l);
   return ()=>{const v=i.value.trim();if(validator&&!validator.test(v))throw Error("input");return v;};
  };
  const update=async(op,data,g)=>{await request(op,data);if(g===generation)await refresh();};
  async function refresh(){
   const g=++generation;summary.textContent="正在读取…";
   try{
    const [rows,settings,offers]=await Promise.all([request(admin?"queue":"mine",{}),request(admin?"settings":"available",{}),request(admin?"offers_admin":"offers",{})]);
    if(g!==generation)return;
    if(!Array.isArray(rows)||!Array.isArray(settings)||!Array.isArray(offers))throw Error("data");
    clearPanels();notifications?.replaceChildren();
    summary.textContent=admin?"待兑付处理："+rows.filter(isPending).length+" 笔（包含待核验来款和待独立复核）":(settings.length?"先看管理员报价。只有确认兑换后才会生成订单。":"暂未开放新申请。请勿转币。");
    if(admin){
     items.append(node("h3","兑付订单"));
     const filters=node("div");filters.className="payout-sections";filters.setAttribute("role","group");filters.setAttribute("aria-label","订单筛选");
     pendingButton=node("button","待兑付处理");pendingButton.type="button";pendingButton.onclick=()=>{pendingOnly=true;applyOrderFilter();};
     allButton=node("button","全部订单");allButton.type="button";allButton.onclick=()=>{pendingOnly=false;applyOrderFilter();};
     filterStatus=node("p");filterStatus.setAttribute("role","status");filters.append(pendingButton,allButton);items.append(filters,filterStatus);
     if(!rows.length)items.append(node("p","暂无兑付订单。"));
     const board=quoting;
     board.append(node("h3","兑付报价"),node("p","按币种发布兑换比例。会员自己填写付款数量；最新报价持续有效，直到更新或撤下。改价只影响新订单。"));
     if(!settings.some(x=>x.enabled))board.append(node("p","暂无开放的收款通道。请先到「收款地址」设置。"));
     for(const route of settings.filter((x,i)=>x.enabled&&settings.findIndex(y=>y.enabled&&y.asset===x.asset)===i)){
      const asset=route.asset, current=offers.find(x=>x.asset===asset), form=node("div");
      form.className="payout-form";
      const active=Boolean(current);
      form.append(node("h4",asset+" → SO"),node("p",current?"当前有效："+"付 "+current.pay_amount+" "+asset+"，得 "+current.so_amount+" SO":"暂无有效报价"));
      if(!active)form.append(node("p","发布报价后，会员才可按该币种创建新订单。"));
      const pay=input(form,"比例基准付款数量",current?.pay_amount??"",amt), so=input(form,"对应 SO 数量",current?.so_amount??"",amt);
      button(active?"更新 "+asset+" 报价":"发布 "+asset+" 报价",async(g)=>{const data={asset,pay:pay(),so:so()};if(confirm("发布报价：会员付 "+data.pay+" "+asset+"，得 "+data.so+" SO？"))await update("publish_offer",data,g);},form);
      if(active)button("撤下 "+asset+" 报价",async(g)=>{if(confirm("撤下此报价？已确认的订单不受影响。"))await update("withdraw_offer",{asset},g);},form);
      board.append(form);
     }
     const editor=receiving;
     editor.append(node("h3","收款地址"),node("p","由超级管理员按币种和网络设置。保存只影响新订单。"));
     for(const [asset,chain] of [["USDT",56],["USDC",56],["BNB",56],...Object.entries(chainTokens).flatMap(([id,t])=>Object.keys(t).map(asset=>[asset,Number(id)]))]){
      const prior=settings.find(s=>s.asset===asset&&s.chain_id===chain), form=node("div");form.className="payout-form";form.append(node("h4",asset+" · "+chains[chain]));
      const receiver=input(form,"收款钱包",prior?.receiver??"",addr);
      const fixedContract=chain===56?bscTokens[asset]:chainTokens[chain]?.[asset];
      const contract=()=>fixedContract??null;
      if(fixedContract){
       const contractLine=node("p","资产合约地址："+fixedContract);
       contractLine.style.overflowWrap="anywhere";
       form.append(contractLine);
       if(chain===56&&prior&&prior.token_contract?.toLowerCase()!==fixedContract){
        form.append(node("p","当前保存的合约与此地址不一致。请核对收款钱包后保存。已生成的订单不会更新，请勿按旧合约付款。"));
       }
      }
      const l=node("label","开放新申请 "),enabled=node("input");
      enabled.type="checkbox";enabled.checked=prior?.enabled===true;l.append(enabled);form.append(l);
      button("保存 "+asset+" 设置",async (g)=>{
       const data={asset,chain,receiver:receiver(),contract:contract(),enabled:enabled.checked};
       if(!confirm("确认 "+(data.enabled?"开放":"关闭")+" "+asset+" 新申请？\n网络："+chains[chain]+"\n收款钱包："+data.receiver+(data.contract?"\n资产合约地址："+data.contract:"")+"\n已报价订单保留原收款资料。"))return;
       await update("configure",data,g);
      },form);editor.append(form);
     }
    }else{
     if(settings.length&&!offers.length)controls.append(node("p","管理员暂未发布报价，请勿转币。"));
     for(const offer of offers.filter(o=>settings.includes(o.asset))){
      const card=node("article");controls.append(card);
      const description="付 "+offer.pay_amount+" "+offer.asset+"，得 "+offer.so_amount+" SO";
      card.append(node("h3",description),node("p","管理员报价"));
      if(rows.some(x=>x.asset===offer.asset&&x.state!=="sent"))card.append(node("p","已有同币种订单，请先查看下方记录。"));
      else{
       const key=crypto.randomUUID();
       button("确认兑换",async(g)=>{if(confirm(description+"。确认后生成订单，不会自动转账。"))await update("accept_offer",{asset:offer.asset,offer:offer.id,key},g);},card);
      }
     }
    }
    for(const o of (admin?[...rows].sort((a,b)=>Number(isPending(b))-Number(isPending(a))):rows)){
     if(!states[o.state]||!["USDT","USDC","BNB"].includes(o.asset))continue;
     const card=node("article");card.style.overflowWrap="anywhere";card.style.minWidth="0";card.tabIndex=-1;
     if(admin){orderCards.push({id:o.id,pending:isPending(o),card});if(isPending(o)){card.style.borderColor="#ffcf62";card.style.borderLeft="4px solid #ffcf62";card.style.paddingLeft="12px";card.append(node("strong","待兑付处理 · "+(o.state==="confirmed"&&o.verification_status!=="verified"?"历史订单待独立复核":"待核验/审核")));}}
     items.append(card);card.append(node("h3",o.asset+" → SO · "+states[o.state]),node("p","订单："+o.id));
     if(o.r2_invoice===true){card.append(node("p","独立充值订单，请在充值终验审核面板操作。"));continue;}if(admin)card.append(node("p","会员钱包："+o.member));
     if(o.pay_amount!==null&&o.so_amount!==null)card.append(node("p","付款 "+o.pay_amount+" "+o.asset+"，可获 "+o.so_amount+" SO"));
     if(o.receiver&&o.state!=="cancelled")card.append(node("p","付款网络："+(chains[o.chain_id]??"未知网络")+" · 收款钱包："+o.receiver));
     if(o.token_contract&&o.state!=="cancelled")card.append(node("p",o.asset+" 合约："+o.token_contract));
     if(o.pay_hash)card.append(node("p","付款哈希："+o.pay_hash));
     if(o.verification_status==="manual_unverified")card.append(node("p","历史人工申报或登记，尚未核验链上到账。请勿据此兑付或重复转账。"));
     if(o.state==="confirmed"&&o.verification_status!=="verified")card.append(node("p","历史确认状态保留，必须独立复核，不代表已核验到账。"));

     if(o.verification_status==="verified")card.append(node("p","双节点链上付款已核验，待人工审核。"));
     if(admin&&((Number.isSafeInteger(o.late_payment_count)&&o.late_payment_count>0)||(Number.isSafeInteger(o.late_manual_count)&&o.late_manual_count>0))){
      const detail=node("div");
      card.append(node("p","取消后已核验付款 "+(o.late_payment_count??0)+" 笔 · 未核验申报 "+(o.late_manual_count??0)+" 笔 · 独立人工审核"));
      button("查看异常到账",async(g)=>{
       const records=await request("late_payments",{id:o.id});
       if(g!==generation)return;
       detail.replaceChildren();
       if(!Array.isArray(records))throw Error("data");
       for(const r of records){
        if(r.order_id!==o.id||!hash.test(r.hash)||!["manual_review","manual_unverified"].includes(r.status))continue;
        const hashLine=node("p","交易哈希："+r.hash);hashLine.style.overflowWrap="anywhere";
        detail.append(node("p","网络："+(chains[r.chain_id]??"未知网络")+" · 登记时间："+new Date(r.seen_at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})),hashLine,node("p",r.status==="manual_unverified"?"仅会员申报，尚未核验；不能直接发 SO 或自动退款。":"已核验，待人工处理；不能直接发 SO 或自动退款。"));
       }
      },card);card.append(detail);
     }
     if(o.payout_hash)card.append(node("p","SO 发放哈希（BNB Smart Chain）："+o.payout_hash));
     if(o.state==="sent"&&!admin)notifications?.append(node("li","历史 SO 发放登记（非新版链上核验） · "+o.so_amount+" SO · "+o.payout_hash));
     if(admin&&o.can_admin_cancel===true&&["requested","quoted"].includes(o.state)){
      button("取消未付款订单",async(g)=>{if(confirm("确认该订单尚未付款、也没有待核验凭证？取消后保留记录和审计时间。已转账的订单请勿取消；如迟到付款，将单独审核。"))await update("admin_cancel",{id:o.id},g);},card);
     }
     if(admin&&o.state==="requested"){
      const pay=input(card,"付款数量","",amt),so=input(card,"SO 数量","",amt);
      button("确认报价",async(g)=>{const data={id:o.id,pay:pay(),so:so()};if(confirm("确认：会员付 "+data.pay+" "+o.asset+"，获得 "+data.so+" SO？"))await update("quote",data,g);},card);
     }
     if(!admin&&o.state==="quoted"){
      card.append(node("p","如果已经转过账，请填写已有交易的哈希，不要再转一次。"));
      if(o.chain_id!==56)card.append(node("p","请在订单指定的网络付款。转账后切回 BNB Smart Chain 登录本站，再提交付款交易哈希。"));
      const tx=input(card,"付款交易哈希","",hash);
      button("已付款，通知管理员",g=>update("report",{id:o.id,hash:tx()},g),card);
     }
     if(admin&&o.state==="review"){
      if(o.verification_status!=="verified")card.append(node("p","仅登记付款凭证，待独立核验，不可直接确认。"));
      if(o.verification_status!=="verified")button("退回付款凭证",async(g)=>{if(confirm("仅在付款哈希有误时退回。会员可重新提交凭证，但不应重复转账。"))await update("return_proof",{id:o.id},g);},card);
      if(o.verification_status==="verified")button("确认来款",async(g)=>{if(confirm("请确认已核对正确网络、转出钱包、收款地址、支付币种和金额，且交易已成功。确认不会发 SO。"))await update("confirm",{id:o.id},g);},card);
     }
     if(admin&&o.state==="confirmed"){
      card.append(node("p",o.verification_status==="verified"?"已核验，等待安全 SO 出款通道。尚未开放出款，请勿手动转账。":"历史人工凭证待独立复核；禁止凭原登记直接发放 SO。"));
     }
    }
    applyOrderFilter();loaded=true;
   }catch(e){if(g!==generation)return;loaded=false;clearPanels();summary.textContent=e?.wrongChain?"请先在管理员钱包切换到 BNB Smart Chain 后刷新。不会进行转账。":"暂时无法读取兑换记录。请勿根据旧画面转账。";}
  }
  root.append(node("h2",admin?"兑付管理":"兑换 SO"),node("p","转账由本人在钱包完成。付款是否核验以订单状态为准，本站不自动转账。"));
  if(admin)root.append(tabs);
  button(admin?"刷新兑付数据":"刷新兑换记录",refresh,root);
  summary.setAttribute("role","status");
  root.append(summary,...(admin?panes.map(([,pane])=>pane):[controls,items]));
  async function focusPending(prefix=null){
   if(!admin)return;
   const ticket=++focusRequest;pendingOnly=true;select(0);
   await refresh();
   if(ticket!==focusRequest||root.hidden)return;
   const pending=orderCards.filter(x=>x.pending);
   const matches=typeof prefix==="string"&&/^[0-9a-f]{8}$/i.test(prefix)?pending.filter(x=>typeof x.id==="string"&&x.id.toLowerCase().startsWith(prefix.toLowerCase())):[];
   const target=(matches.length===1?matches[0].card:pending.length===1?pending[0].card:loaded?items:summary);
   target.tabIndex=-1;target.focus?.({preventScroll:true});target.scrollIntoView?.({behavior:"smooth",block:"start"});
  }
  return {clear,refresh,focusPending,loaded:()=>loaded};
 };
 window.SiduoManualExchange=Object.freeze({mount});
})();

