// CLOSED front-end controller candidate. No wallet action is initiated on page load.
// Production must require a short-lived server-approved request bound to the existing
// dedicated reward wallet and authenticated earlier admin approval. Tests use fake provider.
const must=(x,m)=>{if(!x)throw Error(m)};
const addr=/^0x[0-9a-f]{40}$/;
const hash=/^0x[0-9a-f]{64}$/;
const key=p=>'SIDUO:MIXED:PAYOUT:4:'+p.orderId+':'+p.jobId;
const lower=x=>String(x).toLowerCase();
const quantity=x=>'0x'+BigInt(x).toString(16);
function checkPlan(p){
 must(p?.chain===56&&addr.test(p.payer)&&addr.test(p.token)&&addr.test(p.recipient)&&p.payer!==p.recipient&&hash.test(p.jobId)&&hash.test(p.snapshotHash)&&hash.test(p.tokenCodeHash),'wrong payout plan');
 must(typeof p.amountRaw==='string'&&/^[1-9]\d{0,77}$/.test(p.amountRaw)&&BigInt(p.amountRaw)<(1n<<256n)&&/^(0|[1-9]\d{0,19})$/.test(p.nonce),'wrong amount or nonce');
 must(p.data==='0xa9059cbb'+p.recipient.slice(2).padStart(64,'0')+BigInt(p.amountRaw).toString(16).padStart(64,'0')&&p.value==='0x0','wrong calldata');
}
export function manualPayoutController({provider,api,storage,codec,clock=Date.now}){
 let busy=false;
 async function checkWallet(p){
  const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
  must(chain==='0x38'&&Array.isArray(accounts)&&lower(accounts[0])===p.payer,'请连接指定奖励钱包及BNB Chain');
  const [code,payerCode,raw,latest,pending]=await Promise.all([
   provider.request({method:'eth_getCode',params:[p.token,'latest']}),
   provider.request({method:'eth_getCode',params:[p.payer,'latest']}),
   provider.request({method:'eth_call',params:[{to:p.token,data:'0x70a08231'+p.payer.slice(2).padStart(64,'0')},'latest']}),
   provider.request({method:'eth_getTransactionCount',params:[p.payer,'latest']}),
   provider.request({method:'eth_getTransactionCount',params:[p.payer,'pending']})
  ]);
  must(typeof code==='string'&&codec.keccak256(code)===p.tokenCodeHash&&payerCode==='0x','付款代币或钱包类型未核验');
  must(/^0x[0-9a-f]{64}$/.test(raw)&&BigInt(raw)>=BigInt(p.amountRaw),'奖励钱包余额不足');
  must(BigInt(latest)===BigInt(p.nonce)&&BigInt(pending)===BigInt(p.nonce),'钱包已有待处理交易，请先核验');
 }
 // Explicit confirmation only. An already attempted row can NEVER initiate a second transfer here.
 async function confirm(authorization){
  must(!busy,'付款正在处理');busy=true;
  try{
   const p=authorization?.plan;checkPlan(p);
   must(authorization?.executionAllowed===true&&authorization.status==='approved'&&authorization.expiresAt>clock()&&typeof authorization.ticket==='string'&&authorization.ticket.length>20,'补贴尚未开放或审批已失效');
   const k=key(p);const prior=storage.getItem(k);
   if(prior)throw Error('已有原付款操作，请核验，不要重复付款');
   await checkWallet(p);
   const marked=await api.markAttempt({ticket:authorization.ticket,orderId:p.orderId,jobId:p.jobId});
   must(marked?.status==='attempt_pinned'&&typeof marked.attemptId==='string','未取得唯一付款授权');
   storage.setItem(k,JSON.stringify({attemptId:marked.attemptId,hash:null}));
   // Recheck account/chain/nonce after the server approval persisted. A failure leaves the
   // intent pinned for read-only reconciliation, not an automatic reset.
   await checkWallet(p);
   let tx;
   try{
    tx=await provider.request({method:'eth_sendTransaction',params:[{from:p.payer,to:p.token,value:'0x0',data:p.data,nonce:quantity(p.nonce)}]});
   }catch(e){try{await api.reportUnknown({attemptId:marked.attemptId,orderId:p.orderId,jobId:p.jobId,walletRejected:e?.code===4001})}catch{}throw Error('原付款结果待核验，请勿重复操作')}
   must(hash.test(tx),'原付款凭证待核验，请勿重复操作');
   storage.setItem(k,JSON.stringify({attemptId:marked.attemptId,hash:tx}));
   try{await api.recordHash({attemptId:marked.attemptId,orderId:p.orderId,jobId:p.jobId,hash:tx})}catch{}
   return {status:'verification_pending',txHash:tx,executionAllowed:false};
  }finally{busy=false}
 }
 async function reconcile(p){
  checkPlan(p);const previous=storage.getItem(key(p));must(previous,'暂无原操作');
  let v;try{v=JSON.parse(previous)}catch{throw Error('原操作状态不明，请由管理员核对')}
  if(hash.test(v.hash??''))return api.recordHash({attemptId:v.attemptId,orderId:p.orderId,jobId:p.jobId,hash:v.hash});
  return api.readAttempt({attemptId:v.attemptId,orderId:p.orderId,jobId:p.jobId});
 }
 return {confirm,reconcile};
}
