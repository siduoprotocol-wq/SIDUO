(() => {
 "use strict";
 const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const states={requested:"待管理员报价",quoted:"待会员付款",review:"待核对来款",confirmed:"待安全兑付 / 独立复核",sent:"已登记发放",cancelled:"已取消"};
 const chains={"1":"以太坊主网（ERC‑20）","10":"OP Mainnet 主网","25":"Cronos 主网","50":"XDC 主网","56":"BNB Smart Chain 主网（BEP‑20）","130":"Unichain 主网","137":"Polygon PoS 主网","143":"Monad 主网","146":"Sonic 主网","196":"X Layer 主网","324":"ZKsync Era 主网","480":"World Chain 主网","999":"HyperEVM 主网","1329":"Sei 主网","2222":"Kava EVM 主网","2818":"Morph 主网","8217":"Kaia 主网","8453":"Base 主网","42161":"Arbitrum One 主网","42220":"Celo 主网","43114":"Avalanche C-Chain 主网","57073":"Ink 主网","59144":"Linea 主网"};
 const chainTokens={"1":{"USDT":"0xdac17f958d2ee523a2206206994597c13d831ec7","USDC":"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"},"10":{"USDC":"0x0b2c639c533813f4aa9d7837caf62653d097ff85"},"25":{"USDC":"0x3d7f2c478aafdb65542bcb44bceec05849999d2d"},"50":{"USDC":"0xfa2958cb79b0491cc627c1557f441ef849ca8eb1"},"130":{"USDC":"0x078d782b760474a361dda0af3839290b0ef57ad6"},"137":{"USDC":"0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"},"143":{"USDC":"0x754704bc059f8c67012fed69bc8a327a5aafb603"},"146":{"USDC":"0x29219dd400f2bf60e5a23d13be72b486d4038894"},"196":{"USDC":"0xb6ceceab302e2e4948951ee7843fc24e92933061"},"324":{"USDC":"0x1d17cbcf0d6d143135ae902365d2e5e2a16538d4"},"480":{"USDC":"0x79a02482a880bce3f13e09da970dc34db4cd24d1"},"999":{"USDC":"0xb88339cb7199b77e23db6e890353e22632ba630f"},"1329":{"USDC":"0xe15fc38f6d8c56af07bbcbe3baf5708a2bf42392"},"2222":{"USDT":"0x919c1c267bc06a7039e03fcc2ef738525769109c"},"2818":{"USDC":"0xcfb1186f4e93d60e60a8bdd997427d1f33bc372b"},"8217":{"USDT":"0xd077a400968890eacc75cdc901f0356c943e4fdb"},"8453":{"USDC":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"},"42161":{"USDC":"0xaf88d065e77c8cc2239327c5edb3a432268e5831"},"42220":{"USDT":"0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e","USDC":"0xceba9300f2b948710d2653dd7b07f33a8b32118c"},"43114":{"USDT":"0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7","USDC":"0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e"},"57073":{"USDC":"0x2d270e6886d130d724215a266106e6832161eaed"},"59144":{"USDC":"0x176211869ca2b568f2a7d4ee941e073a821ee1ff"}};
 const addr=/^0x[0-9a-f]{40}$/i, hash=/^0x[0-9a-f]{64}$/i, amt=/^\d{1,18}(\.\d{1,18})?$/;
 const factor=10n**18n;
 const raw=s=>{if(typeof s!=="string"||!amt.test(s))return null;const [a,b=""]=s.split(".");return BigInt(a+b.padEnd(18,"0"));};
 const decimal=n=>(n/factor).toString()+((n%factor)?("."+String(n%factor).padStart(18,"0").replace(/0+$/,"")):"");
 const proofFeedback=Object.freeze({
  pending:"交易仍待链上确认。请稍后提交同一交易哈希，不要再次转账。",
  mismatch:"凭证与此订单的付款钱包、金额或币种不符。请核对并提交正确哈希，不要再次转账。",
  wrong_network:"交易网络未核实，请核对订单网络和交易哈希。",
  reverted:"链上交易失败；请先核实钱包交易记录，不要重复付款。",
  outside_order_window:"交易时间与本订单不符，请联系管理员。",
  ambiguous:"存在付款归属冲突，请联系管理员，不要重复转账。",
  blocked:"交易已关联其他订单或订单状态已变化，请联系管理员。",
  paused:"链上核验已暂停，请勿重复转账，稍后提交原哈希。",
  unavailable:"暂时无法取得两个节点一致的核验结果，请稍后提交原哈希。"
 });
 const mount=(root,mode,request,notifications,orderRoot,openOrders,readPilot,readClosedR2Quote,pilotUI,generalUI)=>{
  if(!root)return {clear(){},refresh(){}};
  const admin=mode==="admin", summary=node("p"), items=node("div"), controls=node("div");
  const orderSummary=node("p");
  orderSummary.setAttribute("role","status");
  const sayOrders=message=>{if(orderRoot)orderSummary.textContent=message;};
  let generation=0;
  const hero=(ready,status=null)=>{const badge=document.querySelector?.("#memberPaneRecharge .so-recharge-preview-badge"),message=badge?.nextElementSibling;const paused=status?.intakeAllowed===false;if(badge)badge.textContent=ready?"● BNB · USDT 可充值":paused?"● 当前通道暂停":"● 充值状态待核验";if(message)message.textContent=ready?"目前支持 BNB 链 USDT 充值，其他币种或网络仅供报价参考。":paused?"当前通道暂停，请稍后刷新状态，勿手动转账。":"请刷新确认充值通道状态，勿手动转账。";};
  const clear=()=>{generation++;if(!admin)hero(false);items.replaceChildren();controls.replaceChildren();summary.textContent="";sayOrders("");notifications?.replaceChildren();};
  const button=(text,fn,parent)=>{const b=node("button",text);b.type="button";parent.append(b);b.onclick=async()=>{const g=generation;b.disabled=true;try{await fn(g);}catch(e){if(g===generation){const message=Object.hasOwn(proofFeedback,e.verification)?proofFeedback[e.verification]:e.status===403?"当前钱包没有这项权限。":e.status===409?"订单状态已变化、通道关闭或交易已登记。请刷新核对，不要重复转账。":"未能确认结果，请刷新核对，不要重复转账。";summary.textContent=message;sayOrders(message);}}finally{b.disabled=false;}};return b;};
  const input=(form,label,value="",validator=null)=>{
   const l=node("label",label+" "),i=node("input");i.value=value;l.append(i);form.append(l);
   return ()=>{const v=i.value.trim();if(validator&&!validator.test(v))throw Error("input");return v;};
  };
  const update=async(op,data,g)=>{await request(op,data);if(g===generation){if(op==="accept_offer"||op==="accept_amount")openOrders?.(false);await refresh();}};
  async function refresh(){
   const g=++generation;summary.textContent="正在读取…";sayOrders("正在读取订单…");
   try{
    const [rows,settings,offers,pilot,r2Status,generalStatus]=await Promise.all([request(admin?"queue":"mine",{}),request(admin?"settings":"available",{}),request(admin?"offers_admin":"offers",{}),!admin&&readPilot?Promise.resolve().then(readPilot).catch(()=>false):false,!admin&&pilotUI?Promise.resolve().then(pilotUI.readStatus).catch(()=>null):null,!admin&&generalUI?Promise.resolve().then(generalUI.readStatus).catch(()=>null):null]);
    if(g!==generation)return;
    if(!Array.isArray(rows)||!Array.isArray(settings)||!Array.isArray(offers))throw Error("data");
    items.replaceChildren();controls.replaceChildren();notifications?.replaceChildren();
    summary.textContent=admin?"待核对来款："+rows.filter(x=>x.state==="review").length+" 笔":(settings.length?"正在核验充值通道状态。":"暂无可用充值报价，请刷新状态。");
    if(admin){
     for(const asset of ["USDT","USDC","BNB"]){
      for(const prior of settings.filter(s=>s.asset===asset))controls.append(node("p",asset+" · "+chains[prior.chain_id]+" · "+(prior.enabled?"已开放":"已关闭")+" · "+prior.receiver));
     }
     const board=node("section");board.append(node("h3","发布兑换报价"),node("p","按币种填写固定的一笔金额。改价只影响新订单，已确认的订单不变。"));controls.append(board);
     for(const route of settings.filter((x,i)=>x.enabled&&settings.findIndex(y=>y.enabled&&y.asset===x.asset)===i)){
      const asset=route.asset, current=offers.find(x=>x.asset===asset), form=node("div");
      form.append(node("h4",asset+" → SO"),node("p",current?"当前报价：付 "+current.pay_amount+" "+asset+"，得 "+current.so_amount+" SO":"未发布报价"));
      const pay=input(form,"会员付款数量",current?.pay_amount??"",amt), so=input(form,"会员收到 SO",current?.so_amount??"",amt);
      button("发布 "+asset+" 报价",async(g)=>{const data={asset,pay:pay(),so:so()};if(confirm("发布报价：会员付 "+data.pay+" "+asset+"，得 "+data.so+" SO？"))await update("publish_offer",data,g);},form);
      if(current)button("撤下 "+asset+" 报价",async(g)=>{if(confirm("撤下此报价？已确认的订单不受影响。"))await update("withdraw_offer",{asset},g);},form);
      board.append(form);
     }
     const editor=node("details");editor.append(node("summary","收款设置（超级管理员）"));controls.append(editor);
     for(const [asset,chain] of [["USDT",56],["USDC",56],["BNB",56],...Object.entries(chainTokens).flatMap(([id,t])=>Object.keys(t).map(asset=>[asset,Number(id)]))]){
      const prior=settings.find(s=>s.asset===asset&&s.chain_id===chain), form=node("div");form.append(node("h4",asset+" · "+chains[chain]));
      const receiver=input(form,"收款钱包",prior?.receiver??"",addr);
      const contract=chain!==56?()=>chainTokens[chain][asset]:asset!=="BNB"?input(form,asset+" 资产合约地址",prior?.token_contract??"",addr):()=>null;
      if(chain!==56)form.append(node("p","资产合约地址："+chainTokens[chain][asset]));
      const l=node("label","开放新申请 "),enabled=node("input");
      enabled.type="checkbox";enabled.checked=prior?.enabled===true;l.append(enabled);form.append(l);
      button("保存 "+asset+" 设置",async (g)=>{
       const data={asset,chain,receiver:receiver(),contract:contract(),enabled:enabled.checked};
       if(!confirm("确认 "+(data.enabled?"开放":"关闭")+" "+asset+" 新申请？\n网络："+chains[chain]+"\n收款钱包："+data.receiver+(data.contract?"\n资产合约地址："+data.contract:"")+"\n已报价订单保留原收款资料。"))return;
       await update("configure",data,g);
      },form);editor.append(form);
     }
    }else{
     if(r2Status&&window.SiduoR2Panels&&pilotUI?.flow){try{window.SiduoR2Panels.mountMember(controls,{status:r2Status,call:pilotUI.call,flow:pilotUI.flow(),alive:()=>g===generation})}catch{}}
     const generalReady=generalStatus?.intakeAllowed===true&&generalStatus.member===generalUI?.member()&&generalStatus.protocol==="numbered_invoice_general"&&Boolean(window.SiduoGeneralPanels&&window.SiduoGeneralWallet);
     if(generalStatus&&window.SiduoGeneralPanels&&generalUI?.flow){try{window.SiduoGeneralPanels.mountMember(controls,{status:generalStatus,call:generalUI.call,flow:generalUI.flow(),member:generalUI.member(),alive:()=>g===generation})}catch{}}
     hero(generalReady,generalStatus);
     summary.textContent=generalReady?"目前支持 BNB 链 USDT 充值 SO；其他币种及网络仅供报价参考。":generalStatus?.intakeAllowed===false?"当前充值通道暂停，请稍后刷新状态。":"充值状态待核验，请刷新后重试。";
     const listed=offers.filter(o=>settings.includes(o.asset));
     const board=node("section"), title=node("h3","今日充值报价");
     board.className="so-recharge-board";
     title.id="exchange-offers-title";board.setAttribute("aria-labelledby",title.id);
     board.append(title,node("p","正式充值：先输入购买 SO 数量（每笔 10–1000 个整数），系统按报价计算应付金额。"));controls.append(board);
     if(!listed.length)board.append(node("p",settings.length?"管理员暂未发布报价，请勿转币。":"暂无开放币种。"));
     else{
      const table=node("table"),thead=node("thead"), header=node("tr"), body=node("tbody");
      table.setAttribute("aria-labelledby",title.id);
      table.style.width="100%";table.style.borderCollapse="collapse";table.style.tableLayout="fixed";table.className="so-recharge-quote-table";
      const format=(cell)=>{cell.style.textAlign="left";cell.style.padding="0.6rem 0.35rem";cell.style.borderBottom="1px solid #32425a";return cell;};
      for(const [i,label] of ["报价基准","对应 SO","操作"].entries()){const th=format(node("th",label));th.scope="col";th.style.width=["18%","16%","66%"][i];header.append(th);}
      thead.append(header);table.append(thead,body);board.append(table);
      for(const offer of listed){
       const row=node("tr"),action=format(node("td"));
       const pay=offer.pay_amount+" "+offer.asset, receive=offer.so_amount+" SO";
       const base=format(node("td",pay)),target=format(node("td",receive));base.className="so-rate-base";target.className="so-rate-target";action.className="so-rate-action";
       row.append(base,target,action);body.append(row);
       const outstanding=rows.filter(x=>x.asset===offer.asset&&!["sent","cancelled"].includes(x.state));
       if(outstanding.length){
        const notice=node("div");notice.className="so-recharge-order-notice";
        notice.append(node("p","已有 "+outstanding.length+" 笔待处理订单 · "+(generalReady&&offer.asset==="USDT"?"不影响新独立订单":"不影响报价预览")));
        if(openOrders)button("查看订单",()=>openOrders(true),notice);
        action.append(notice);
       }
       {
        const key=crypto.randomUUID(), selectLabel=node("label","付款网络 "), choice=node("select");
        const options=Array.isArray(offer.networks)?offer.networks.filter(n=>chains[n]):[56];
        if(options.length>1)choice.append(new Option("请选择",""));
        for(const n of options)choice.append(new Option(chains[n],String(n)));
        if(options.length===1)choice.value=String(options[0]);
        const l=node("label","你要购买多少 SO "), amount=node("input"), preview=node("p");
        amount.inputMode="numeric";amount.autocomplete="off";amount.maxLength=4;
        amount.setAttribute("placeholder","10–1000");amount.setAttribute("aria-label","购买 SO 数量（整数）");amount.style.width="100%";amount.style.boxSizing="border-box";l.append(amount);
        selectLabel.append(choice);choice.style.maxWidth="100%";action.append(l,selectLabel);
        preview.setAttribute("aria-live","polite");preview.className="so-recharge-quote-preview";action.append(preview);
        const checked=node("p");checked.className="so-recharge-quote-check";checked.setAttribute("role","status");action.append(checked);
        let verifySequence=0,verifyTimer=null;
        const quote=()=>{
         const input=amount.value.trim(),soQty=/^[0-9]{1,4}$/.test(input)?BigInt(input):0n;
         if(soQty<10n||soQty>1000n)return {error:"amount"};
         const payRate=raw(offer.pay_amount),soRate=raw(offer.so_amount),chain=Number(choice.value);
         if(!options.includes(chain))return {error:"network"};
         if(!payRate||!soRate)return {error:"rate"};
         // Exact inverse of the published rate. Never round a member's payment
         // up or down just to force an integer SO outcome; reject unrepresentable quotes.
         const numerator=soQty*factor*payRate;
         if(numerator%soRate!==0n)return {error:"precision"};
         const payRaw=numerator/soRate;
         if(payRaw<=0n||(chain!==56&&payRaw%1000000000000n)||!amt.test(decimal(payRaw)))return {error:"precision"};
         return {amount:decimal(payRaw),expected_so:soQty.toString(),chain};
        };
        const calculate=()=>{
         const q=quote();
         preview.textContent=amount.value.trim()===""?"输入购买数量后显示应付金额":q.error==="amount"?"正式充值每笔 10–1000 SO，且 SO 数量必须为整数。":q.error==="network"?"请选择付款网络。":q.error==="rate"?"当前报价不可用，请稍后刷新。":q.error==="precision"?"当前数量无法按所选网络精确报价，请调整 SO 数量或付款网络。":"需要支付 "+q.amount+" "+offer.asset;
         const allowed=generalReady&&!q.error&&q.chain===56&&offer.asset==="USDT"&&typeof offer.id==="string";
         go.disabled=!allowed;go.textContent=allowed?"创建充值订单":amount.value.trim()===""?"请输入充值数量":q.error==="amount"||q.error==="precision"?"请调整充值数量":q.error==="network"?"请选择付款网络":q.error==="rate"?"报价待更新":offer.asset!=="USDT"||q.chain!==56?"该通道仅供报价":generalStatus?.intakeAllowed===false?"当前通道暂停":"充值状态待核验";
         const seq=++verifySequence;
         if(verifyTimer!==null){clearTimeout(verifyTimer);verifyTimer=null;}
         checked.textContent=allowed?"下单后再核对钱包付款":!q.error&&(offer.asset!=="USDT"||q.chain!==56)?(generalReady?"请使用 BNB 链 USDT 充值":"此通道仅供报价参考，勿手动转账"):q.error?"请先填写有效数量和网络":generalStatus?.intakeAllowed===false?"当前通道暂停，请刷新状态":"充值状态待核验，请刷新后重试";
         if(!allowed&&!q.error&&q.chain===56&&offer.asset==="USDT"&&typeof readClosedR2Quote==="function"&&typeof offer.id==="string"){
          checked.textContent="正在核对后台报价…";
          verifyTimer=setTimeout(async()=>{
           try{
            const r=await readClosedR2Quote(offer.id,Number(q.expected_so));
            if(seq!==verifySequence||g!==generation)return;
            if(r?.status==="preview_closed"&&r.payment_allowed===false&&r.execution_allowed===false&&r.chain===56&&r.asset==="USDT"&&r.offer_id===offer.id&&r.whole_so===Number(q.expected_so)&&r.pay_raw===raw(q.amount)?.toString())checked.textContent="后台报价已核对 · 此报价非付款订单";
            else checked.textContent="报价暂未核对 · 请刷新报价";
           }catch{if(seq===verifySequence&&g===generation)checked.textContent="报价暂未核对 · 请刷新报价";}
          },450);
         }
        };
        const go=node("button","请输入充值数量");go.type="button";go.disabled=true;go.className="so-recharge-action";action.append(go);
        go.onclick=async()=>{const q=quote();if(!generalReady||q.error||q.chain!==56||offer.asset!=="USDT"||g!==generation)return;go.disabled=true;try{await window.SiduoGeneralPanels.issue(action,{status:generalStatus,call:generalUI.call,flow:generalUI.flow(),alive:()=>g===generation,member:generalUI.member(),offer:offer.id,whole:Number(q.expected_so),expectedRaw:raw(q.amount).toString()});checked.textContent="订单已创建，请核对本单。";}catch(e){checked.textContent=String(e?.message||"请核对原订单").slice(0,180)}finally{if(g===generation)calculate();}};
        amount.oninput=choice.onchange=calculate;calculate();
       }
      }
     }
    }
    if(orderRoot)sayOrders(rows.length?"":"暂无 SO 兑付订单。");
    for(const o of rows){
     if(!states[o.state]||!["USDT","USDC","BNB"].includes(o.asset))continue;
     const card=node("article");card.style.overflowWrap="anywhere";card.style.minWidth="0";items.append(card);card.append(node("h3",o.asset+" → SO · "+states[o.state]),node("p","订单："+o.id));
     if(o.r2_invoice===true){card.append(node("p","独立编号付款订单。请在「充值 SO」试运行面板核对原订单；不要手动转入收款钱包。"));if(o.pay_hash)card.append(node("p","来款凭证："+o.pay_hash));if(o.payout_hash)card.append(node("p","发放凭证："+o.payout_hash));continue;}
     if(admin)card.append(node("p","会员钱包："+o.member));
     if(o.pay_amount!==null&&o.so_amount!==null)card.append(node("p","付款 "+o.pay_amount+" "+o.asset+"，可获 "+o.so_amount+" SO"));
     if(o.receiver&&o.state!=="cancelled"&&(o.state!=="quoted"||o.verification_required===true))card.append(node("p","付款网络："+(chains[o.chain_id]??"未知网络")+" · 收款钱包："+o.receiver));
     if(o.token_contract&&o.state!=="cancelled"&&(o.state!=="quoted"||o.verification_required===true))card.append(node("p",o.asset+" 合约："+o.token_contract));
     if(o.pay_hash)card.append(node("p","付款哈希："+o.pay_hash));
     if(o.verification_status==="manual_unverified")card.append(node("p","历史人工申报或登记，尚未核验链上到账。请勿据此兑付或重复转账。"));
     if(o.state==="confirmed"&&o.verification_status!=="verified")card.append(node("p","历史确认状态保留，必须独立复核，不代表已核验到账。"));

     if(o.verification_status==="verified")card.append(node("p",o.state==="sent"?"链上付款已核验，SO 发放记录已登记，请核对下方交易哈希。":"链上付款已核验，仍须管理员审核。"));
     if(o.verification_status==="pending_verification"&&o.state==="quoted")card.append(node("p","提交哈希后核验链上到账。"));
     if(Number.isSafeInteger(o.late_payment_count)&&o.late_payment_count>0)card.append(node("p","取消后已核验付款 "+o.late_payment_count+" 笔，等待人工审核。"));
     if(o.payout_hash)card.append(node("p","SO 发放哈希（BNB Smart Chain）："+o.payout_hash));
     if(o.state==="sent"&&!admin)notifications?.append(node("li","SO 发放记录 · "+o.so_amount+" SO · "+(o.payout_hash??"缺少发放凭证，需独立核验")));
     if(admin&&o.state==="requested"){
      const pay=input(card,"付款数量","",amt),so=input(card,"SO 数量","",amt);
      button("确认报价",async(g)=>{const data={id:o.id,pay:pay(),so:so()};if(confirm("确认：会员付 "+data.pay+" "+o.asset+"，获得 "+data.so+" SO？"))await update("quote",data,g);},card);
     }
     if(!admin&&o.can_cancel===true){
      button("取消订单",async(g)=>{if(confirm("确认尚未转账？取消后请勿向此订单付款。如果已经转账，请保留订单并提交付款凭证。"))await update("cancel",{id:o.id},g);},card);
     }
     if(!admin&&o.state==="cancelled"){
      card.append(node("p","请勿向已取消的订单付款。"));
      if(o.verification_required===true){
       card.append(node("p","如果此前已转账，请提交原交易哈希供核验，确认后进入独立人工审核，不自动兑付或退款。"));
       const late=input(card,"此前付款交易哈希","",hash);
       button("核验取消前后到账",g=>update("report",{id:o.id,hash:late()},g),card);
       }else {
       card.append(node("p","如果之前已经转账，只提交原交易哈希供管理员独立核对，不要重复转账。此操作不会标记已到账或自动发放SO。"));
       const late=input(card,"此前付款交易哈希","",hash);
       button("提交取消前后付款凭证",g=>update("report",{id:o.id,hash:late()},g),card);
      }
      if(Number.isSafeInteger(o.late_manual_count)&&o.late_manual_count>0)card.append(node("p","已提交 "+o.late_manual_count+" 笔未核验凭证，等待人工复核，不代表到账。"));
     }
     if(!admin&&o.state==="quoted"){
      if(o.verification_required!==true)card.append(node("p","此历史人工通道暂停新付款。已付款仅提交原凭证，不要转账。"));
      if(o.verification_required===true&&chains[o.chain_id]&&typeof o.receiver==="string"&&addr.test(o.receiver)&&!/^0x0{40}$/i.test(o.receiver)&&typeof o.pay_amount==="string"&&amt.test(o.pay_amount)&&/[1-9]/.test(o.pay_amount)){
       const panel=node("details"), title=node("summary","钱包手动付款"), status=node("p");
       status.setAttribute("role","status");
       panel.append(title,node("p","打开你用于登录的钱包，选择「发送」。本站不会打开交易确认，也不会自动扣款。"),
        node("p","请核对网络、币种、金额和收款地址。已转账的订单请直接提交原交易哈希，不要再转一次。"));
       const addCopy=(label,value)=>{
        const row=node("p"), text=node("code",value);
        text.style.overflowWrap="anywhere";
        row.append(node("span",label+"："),text);
        button("复制"+label,async(requestGeneration)=>{
         try{await navigator.clipboard.writeText(value);if(requestGeneration===generation)status.textContent="已复制"+label+"。";}
         catch{if(requestGeneration===generation)status.textContent="无法自动复制，请手动选中并复制"+label+"。";}
        },row);
        panel.append(row);
       };
       panel.append(node("p","付款网络："+chains[o.chain_id]+" · 币种："+o.asset));
       addCopy("付款金额",o.pay_amount);addCopy("收款地址",o.receiver);
       panel.append(status);
       card.append(panel);
      }
      card.append(node("p","如果已经转过账，请填写已有交易的哈希，不要再转一次。"));
      if(o.verification_required===true&&o.chain_id!==56)card.append(node("p","请在订单指定的网络付款。转账后切回 BNB Smart Chain 登录本站，再提交付款交易哈希。"));
      const tx=input(card,"付款交易哈希","",hash);
      button(o.verification_required===true?"核验付款并通知管理员":"提交此前付款凭证（未核验）",g=>update("report",{id:o.id,hash:tx()},g),card);
     }
     if(admin&&o.state==="review"){
      if(o.verification_status!=="verified")card.append(node("p","仅登记付款凭证，待独立核验，不可直接确认。"));
      button("退回付款凭证",async(g)=>{if(confirm("仅在付款哈希有误时退回。会员可重新提交凭证，但不应重复转账。"))await update("return_proof",{id:o.id},g);},card);
      if(o.verification_status==="verified")button("确认来款",async(g)=>{if(confirm("请确认已核对正确网络、转出钱包、收款地址、支付币种和金额，且交易已成功。确认不会发 SO。"))await update("confirm",{id:o.id},g);},card);
     }
     if(admin&&o.state==="confirmed"){
      card.append(node("p",o.verification_status==="verified"?"已核验，等待安全 SO 出款通道。尚未开放出款，请勿手动转账。":"历史人工凭证待独立复核；禁止凭原登记直接发放 SO。"));
     }
    }
   }catch(e){if(g!==generation)return;items.replaceChildren();controls.replaceChildren();summary.textContent="暂时无法读取兑换记录。请勿根据旧画面转账。";sayOrders("暂时无法读取订单，请刷新重试。");}
  }
  root.append(node("h2",admin?"SO 兑换管理":"自助充值报价"),node("p",admin?"转账由本人在钱包完成。付款是否核验以订单状态为准，本站不自动转账。":"当前只提供充值报价预览。正式开通后由会员在钱包确认付款。"));
  const refreshButton=button(orderRoot?"刷新报价":"刷新兑换记录",refresh,root);
  if(!admin){refreshButton.className="so-recharge-refresh";summary.className="so-recharge-status";}
  root.append(summary,controls);
  if(orderRoot){
   orderRoot.append(node("h2","我的订单"),node("p","SO 兑付订单及付款状态。"),orderSummary);
   button("刷新订单",refresh,orderRoot);
   orderRoot.append(items);
  }else root.append(items);
  return {clear,refresh};
 };
 window.SiduoManualExchange=Object.freeze({mount});
})();

