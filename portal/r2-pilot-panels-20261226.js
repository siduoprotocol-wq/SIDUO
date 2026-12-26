(() => {
"use strict";
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e},H=/^0x[0-9a-f]{64}$/i;
const errorText=e=>e?.message&&e.message!=="wallet"&&e.message!=="login"?String(e.message).slice(0,180):"本次操作未确认。请刷新状态或提交原哈希，不要重复转账。";
function button(root,text,call,out){const b=node("button",text);b.type="button";root.append(b);b.onclick=async()=>{b.disabled=true;try{await call()}catch(e){out.textContent=errorText(e)}finally{b.disabled=false}};return b;}
function mountMember(root,{status,call,flow,alive=()=>true}){
 if(!root||!status||!alive()||!status.order)return;
 const host=node("section"),out=node("p"),hash=node("input");host.className="so-recharge-board";host.style.overflowWrap="anywhere";out.setAttribute("role","status");hash.type="text";hash.placeholder="原付款交易哈希";hash.autocomplete="off";hash.spellcheck=false;hash.style.width="100%";hash.style.boxSizing="border-box";
 root.append(host);host.append(node("h3","SO 充值 · 单笔终验"),node("p","仅本指定会员，10 SO · BNB Smart Chain (USDT)。普通充值仍关闭。"),out);
 let quote=null;
 const active=()=>alive()&&host.isConnected;
 const report=async()=>{const h=hash.value.trim().toLowerCase();if(!H.test(h))throw Error("请填写钱包中的原付款交易哈希。");const r=await call("verify",{order_id:status.order,tx_hash:h});if(active())out.textContent=r?.status==="payment_verified_waiting_admin"?"链上已到账。等待管理员审核，系统不再重复付款。":"暂未完成到账核验，请提交同一哈希。";};
 if(status.pay_hash)hash.value=status.pay_hash;
 else try{const prior=flow.recorded("pay",status.order);if(H.test(prior||""))hash.value=prior}catch{}
 if(status.payout_hash||status.order_state==="sent"){
  out.textContent="SO 已完成发放。请到「我的资产」查看链上余额。";return;
 }
 if(status.order_state==="review"){out.textContent="已登记来款，等待管理员审核及自动结算。";return;}
 const detail=node("p"),actions=node("div");host.append(detail,actions);
 const update=async()=>{if(!quote||!active())return;const s=await flow.paymentState(quote);if(!active())return;detail.textContent="应付 "+window.SiduoR2Wallet.decimal(s.required)+" USDT · 钱包余额 "+window.SiduoR2Wallet.decimal(s.balance)+" USDT";
  approve.disabled=s.paid||!s.active||BigInt(s.balance)<BigInt(s.required)||s.allowance!=="0";pay.disabled=s.paid||!s.active||BigInt(s.balance)<BigInt(s.required)||s.allowance!==s.required;
  if(s.paid)out.textContent="链上订单已付款。请提交原交易哈希，不要重复支付。";};
 const approve=button(actions,"仅授权本单金额",async()=>{if(!quote)throw Error("先读取唯一订单。");const x=await flow.approve(quote);if(active())out.textContent=x.status==="submitted"?"授权交易已提交，请稍后刷新授权状态。":x.status==="already_exact"?"本单授权已生效。":"操作未重复发送，请核对钱包。";await update()},out);
 const pay=button(actions,"在钱包确认付款",async()=>{if(!quote)throw Error("先读取唯一订单。");const x=await flow.pay(quote);if(!active())return;if(x.hash)hash.value=x.hash;if(x.status==="submitted"||x.status==="reconcile_only"){out.textContent="请核对原付款哈希，等待到账。不要再次付款。";if(x.hash)try{await report()}catch{}}},out);
 approve.disabled=true;pay.disabled=true;
 if(status.intakeAllowed&&status.enabled){
  const issue=button(host,status.order_state==="quoted"?"读取原充值订单":"生成唯一 10 SO 订单",async()=>{quote=await call("issue",{offer_id:status.offer,whole_so:10});window.SiduoR2Wallet.validateQuote(quote);if(active())out.textContent="订单已生成。先核对报价，再确认本单授权及付款。";await update();},out);
  host.insertBefore(issue,detail);button(host,"刷新授权和余额",update,out);
 }else{out.textContent="入金已停止，不要进行新付款；已有付款只提交原交易哈希。";}
 if(status.order_state==="quoted"||hash.value||status.order_state===null){const l=node("label","原交易哈希 ");l.append(hash);host.append(l);button(host,"核验原付款",report,out);}
}
function mountAdmin(root,{status,call,flow,alive=()=>true}){
 if(!root||!status||status.phase==="closed"||!alive())return;
 const host=node("article"),out=node("p");host.style.overflowWrap="anywhere";out.setAttribute("role","status");root.append(host);host.append(node("h3","10 SO 单笔充值 · 审核"),node("p","会员："+status.member+" · 订单："+status.order_id),out);
 const active=()=>alive()&&host.isConnected;
 if(status.payout_hash||status.order_state==="sent"){out.textContent="已完成自动发放并登记链上凭证。";return}
 if(status.phase==="configured"){
  out.textContent="仅允许核验已批准的原储备入金凭证。未开放任何会员付款。";
  const h=node("input");h.placeholder="原 10 SO 储备入金哈希";h.style.width="100%";host.append(h);button(host,"核验原储备凭证",async()=>{const x=h.value.trim().toLowerCase();if(!H.test(x))throw Error("请填写原储备凭证。");const r=await call("funding_verify",{tx_hash:x});if(active())out.textContent=r?.status==="funding_verified"?"储备到账已核验。付款尚未开放。":"尚未核验，请勿重复入金。";},out);return;
 }
 if(status.approval_hash){out.textContent="审核已在链上确认，等待限时自动结算。无需再次签名。";return;}
 if(status.order_state!=="review"){out.textContent="尚无已核验的会员来款。";return}
 const hash=node("input");hash.placeholder="原审核交易哈希";hash.style.width="100%";hash.style.boxSizing="border-box";
 const verify=async()=>{const h=hash.value.trim().toLowerCase();if(!H.test(h))throw Error("请填写原审核交易哈希。");const r=await call("review_verify",{tx_hash:h});if(active())out.textContent=r?.status==="approved_waiting_automatic_settlement"?"审核已确认，等待一次自动结算。":"正在等待确认，请勿再次审核。";};
 let expected=null;
 button(host,"核对订单并准备一次审核",async()=>{expected=await call("review_prepare",{});if(!active())return;
  if(expected?.status==="approved_waiting_automatic_settlement"){out.textContent="已有审核，无需重签。";return}
  window.SiduoR2Wallet.adminData(expected);out.textContent="已核对来款，10 SO → "+status.member+"。";review.disabled=false;
  const old=flow.recorded("review",expected.batch_id);if(H.test(old||""))hash.value=old;},out);
 const review=button(host,"在钱包确认本次审核",async()=>{if(!expected)throw Error("先核对订单。");const r=await flow.review(expected);if(!active())return;if(r.hash)hash.value=r.hash;out.textContent="等待审核交易确认，请勿重复签名。";if(r.hash)try{await verify()}catch{}},out);review.disabled=true;
 host.append(hash);button(host,"核验原审核凭证",verify,out);
}
window.SiduoR2Panels=Object.freeze({mountMember,mountAdmin});
})();
