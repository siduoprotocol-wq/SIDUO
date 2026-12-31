// Independent reviewer UI candidate. No member/admin/payout access. Default closed.
// Browser session stays in memory, never localStorage/sessionStorage, URLs, or logs.
export const CLOSED_BUILD=true;
const ORIGIN="https://siduoprotocol.com",ENDPOINT="https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-trade-reward-independent";
const W=/^0x[a-f0-9]{40}$/,U=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,TX=/^0x[a-f0-9]{64}$/,S=/^ir1\.[a-f0-9]{64}$/,SIG=/^0x[a-fA-F0-9]{130}$/;
const hex=t=>'0x'+Array.from(new TextEncoder().encode(t),n=>n.toString(16).padStart(2,'0')).join('');
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const safeWindow=(e,now,max)=>typeof e==='string'&&Number.isFinite(Date.parse(e))&&Date.parse(e)>now&&Date.parse(e)<=now+max;
function verifyChallenge(c,a,now){
 if(!plain(c)||!U.test(c.nonce??'')||!safeWindow(c.expires_at,now,5*60000))return false;
 return c.message===['SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in','Domain: '+ORIGIN,'Scope: trade-reward-independent-review-v1','Chain ID: 56','Wallet: '+a,'Nonce: '+c.nonce,'Expires (UTC epoch seconds): '+Math.floor(Date.parse(c.expires_at)/1000),'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'].join('\n');
}
function safeEntry(e){
 if(!plain(e)||!U.test(e.order_id??'')||!['buyer','seller'].includes(e.side)||![e.wallet,e.buyer,e.seller].every(x=>W.test(x??''))||e.wallet!==(e.side==='buyer'?e.buyer:e.seller)||!['USDT','USDC'].includes(e.asset)||!TX.test(e.deposit_tx??'')||!TX.test(e.settlement_tx??'')||typeof e.gross_raw!=='string'||!/^\d+$/.test(e.gross_raw)||typeof e.so_amount!=='string'||!/^\d+(\.\d+)?$/.test(e.so_amount))return false;
 return true;
}
export function makeReviewerApi({publishableKey,fetcher=fetch}){
 return async body=>{
  if(CLOSED_BUILD)throw Error('审核入口暂未启用。');
  const r=await fetcher(ENDPOINT,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  const data=await r.json();if(!r.ok)throw Error('审核身份或操作暂未核验。');return data;
 };
}
export function createReviewerController({provider,api,now=Date.now,onClear=()=>{}}){
 if(!provider?.request||typeof api!=='function')throw Error('请先选择独立审核钱包。');
 let actor=null,session=null,expiry=0,queue=[],generation=0,disposed=false;
 const clear=()=>{generation++;actor=null;session=null;expiry=0;queue=[];onClear()};
 const events=['accountsChanged','chainChanged','disconnect'];for(const e of events)provider.on?.(e,clear);
 const context=async a=>{const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);if(disposed||chain!=='0x38'||String(accounts?.[0]??'').toLowerCase()!==a){clear();throw Error('钱包或网络已切换。请重新连接独立审核钱包。')}};
 const auth=async()=>{if(!actor||!session||now()>=expiry){clear();throw Error('审核会话已过期，请重新登录。')}const a=actor,token=session,g=generation;await context(a);if(g!==generation||session!==token)throw Error('会话已变更');return {a,token,g}};
 async function check(cur){await context(cur.a);if(generation!==cur.g||session!==cur.token||now()>=expiry){clear();throw Error('会话已变更')}}
 return {
  async connect(){if(disposed)throw Error('已关闭');clear();const g=generation,[accounts,chain]=await Promise.all([provider.request({method:'eth_requestAccounts'}),provider.request({method:'eth_chainId'})]);const a=String(accounts?.[0]??'').toLowerCase();if(g!==generation||!W.test(a)||chain!=='0x38'){clear();throw Error('请切换到独立审核钱包与 BNB Chain。')}await context(a);if(g!==generation)throw Error('钱包已变更');actor=a;return a;},
  async signIn(){
   if(!actor||session)throw Error('请先连接钱包，勿重复签名。');const a=actor,g=generation;await context(a);const c=await api({op:'challenge',actor:a,chain:56});
   if(g!==generation||actor!==a||!verifyChallenge(c,a,now()))throw Error('登录消息不符合独立审核范围。');
   await context(a);if(g!==generation)throw Error('钱包已变更');
   const signature=await provider.request({method:'personal_sign',params:[hex(c.message),a]});
   await context(a);if(g!==generation||actor!==a||!SIG.test(signature??'')||Date.parse(c.expires_at)<=now())throw Error('登录请求已变化，请重新连接。');
   const r=await api({op:'signin',actor:a,chain:56,nonce:c.nonce,signature});await context(a);
   if(g!==generation||r?.actor!==a||!S.test(r.session??'')||!safeWindow(r.expires_at,now(),15*60000))throw Error('审核会话未核验。');
   session=r.session;expiry=Date.parse(r.expires_at);return {actor:a,expires_at:r.expires_at};
  },
  async read(){const cur=await auth(),r=await api({op:'queue',session:cur.token});await check(cur);if(!plain(r)||!['closed','review_only'].includes(r.state)||r.payout_enabled!==false||!Array.isArray(r.entries)||!r.entries.every(safeEntry)||r.entries.length>100)throw Error('审核队列暂未核验。');queue=r.entries;return {state:r.state,entries:queue.map(x=>({...x})),payout_enabled:false};},
  async review({order,side,decision,ownership_checked}){
   if(!queue.some(x=>x.order_id===order&&x.side===side)||!['approved','rejected'].includes(decision)||ownership_checked!==(decision==='approved'))throw Error('请核对本条审核记录。');
   const cur=await auth(),r=await api({op:'review',session:cur.token,order,side,decision,ownership_checked});await check(cur);
   if(r?.payout_enabled!==false||!['approved','rejected','already_processed','ineligible','independent_review_required','closed'].includes(r.state))throw Error('审核结果待核验，勿重复处理。');
   queue=queue.filter(x=>x.order_id!==order||x.side!==side);return r.state;
  },
  async logout(){const token=session;clear();if(token)try{await api({op:'logout',session:token})}catch{}},
  dispose(){disposed=true;clear();for(const e of events)provider.removeListener?.(e,clear);},
 };
}
const el=(d,tag,t)=>{const e=d.createElement(tag);if(t!==undefined)e.textContent=t;return e};
export function mountReviewerUi({host,provider,api,confirmUser=window.confirm}){
 const d=host.ownerDocument,info=el(d,'p','连接独立审核钱包。仅审核交易奖励，不会发放 SO。'),connect=el(d,'button','连接审核钱包'),signin=el(d,'button','签名登录审核'),refresh=el(d,'button','刷新审核队列'),logout=el(d,'button','退出'),rows=el(d,'section');
 for(const b of [connect,signin,refresh,logout])b.type='button';signin.disabled=refresh.disabled=logout.disabled=true;
 host.replaceChildren(el(d,'h1','独立交易奖励审核'),info,connect,signin,refresh,logout,rows);
 const ctl=createReviewerController({provider,api,onClear:()=>{rows.replaceChildren();signin.disabled=refresh.disabled=logout.disabled=true;}});
 let busy=false;
 const run=async(fn)=>{if(busy)return;busy=true;try{await fn()}catch(e){info.textContent=e.message??'审核待核验。'}finally{busy=false}};
 connect.onclick=()=>run(async()=>{const a=await ctl.connect();info.textContent='审核钱包：'+a.slice(0,6)+'…'+a.slice(-4)+'。仅签名登录，不会发送交易。';signin.disabled=false;});
 signin.onclick=()=>run(async()=>{await ctl.signIn();signin.disabled=true;refresh.disabled=logout.disabled=false;info.textContent='审核已登录。';await load()});
 logout.onclick=()=>run(async()=>{await ctl.logout();info.textContent='已退出审核。'});
 refresh.onclick=()=>run(load);
 async function load(){const r=await ctl.read();rows.replaceChildren();if(r.state==='closed'){rows.append(el(d,'p','交易奖励尚未开放。'));return;}
 for(const e of r.entries){
  const card=el(d,'article'),h=el(d,'h2','订单 '+e.order_id.slice(-8)+' · '+(e.side==='buyer'?'买家':'卖家'));card.append(h,el(d,'p','奖励 '+e.so_amount+' SO（审核不是发放）'));
  const detail=el(d,'details');detail.append(el(d,'summary','核对买卖双方及链上凭证'),el(d,'p','买家钱包 '+e.buyer),el(d,'p','卖家钱包 '+e.seller),el(d,'p','付款凭证 '+e.deposit_tx),el(d,'p','结算凭证 '+e.settlement_tx));card.append(detail);
  const label=el(d,'label','已核对真实交易凭证及双方关联控制关系'),box=el(d,'input');box.type='checkbox';label.prepend(box);
  const approve=el(d,'button','批准记录'),reject=el(d,'button','拒绝记录');approve.type=reject.type='button';approve.disabled=true;box.onchange=()=>approve.disabled=!box.checked;
  const decide=async decision=>{if(decision==='approved'&&!box.checked)return;if(!confirmUser((decision==='approved'?'批准':'拒绝')+'这条审核记录？本操作不会发放代币。'))return;const st=await ctl.review({order:e.order_id,side:e.side,decision,ownership_checked:decision==='approved'});info.textContent='审核结果：'+({approved:'已批准记录',rejected:'已拒绝记录',already_processed:'原记录已处理',ineligible:'不符合审核条件',independent_review_required:'需要独立核验',closed:'审核尚未开放'}[st]??'待核验');await load();};
  approve.onclick=()=>run(()=>decide('approved'));reject.onclick=()=>run(()=>decide('rejected'));card.append(label,approve,reject);rows.append(card);
 }
 if(!r.entries.length)rows.append(el(d,'p','暂无待审核奖励。'));
 }
 return ()=>ctl.dispose();
}
