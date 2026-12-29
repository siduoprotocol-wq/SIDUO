// Zero-Gas expiry: no signing, no transactions. Ambiguous receipt/registration is left for reconciliation.
import {keccak256,toHex,parseAbi,encodeFunctionData,decodeFunctionResult} from 'viem';
import {collectMixedWalletState,mixedManifestDigest} from './mixed-wallet-plan-v4.mjs';
const Z='0x'+'0'.repeat(64),A0='0x'+'0'.repeat(40),must=(x,m)=>{if(!x)throw Error(m)},h=/^0x[0-9a-f]{64}$/;
const R=parseAbi(['function invoices(bytes32) view returns(address)']);
export async function proveMixedExpiry({ctx,route,nodes,now,registeredRead=collectMixedWalletState}){
 must(ctx?.mode==='mixed_v4'&&ctx.executionAllowed===false&&route?.asset==='SO'&&route.verified===true&&route.chain===56&&ctx.baseSnapshot?.registry===route.registry&&ctx.baseSnapshot?.token===route.token&&ctx.baseSnapshot.orderId===ctx.orderId&&Number(ctx.baseSnapshot.payUntil)<now,'expired order identity');
 must(nodes?.length===2&&new Set(nodes.map(n=>n.provider)).size===2&&nodes.some(n=>n.provider==='bsc-dataseed.bnbchain.org')&&nodes.some(n=>n.provider==='bnb-mainnet.g.alchemy.com'),'pinned independent providers');
 const b=ctx.baseSnapshot,core={chain:56,asset:'SO',orderId:ctx.orderId,registry:route.registry,token:route.token,registryCodeHash:route.registryCodeHash,tokenCodeHash:route.tokenCodeHash,payUntil:b.payUntil,baseSnapshot:b,dualFinalized:true,vaultBalanceRaw:'0',paymentProof:Z,providerA:nodes[0].provider,providerB:nodes[1].provider};
 let proof;
 if(ctx.state==='awaiting_payment'){
  const m=ctx.manifest;must(m&&mixedManifestDigest(m)===m.digest,'registered manifest');
  const s=await registeredRead({ctx,actor:ctx.buyer,route,nodes,now});
  must(s.dualFinalized===true&&s.manifestDigest===m.digest&&s.orderKey===m.orderKey&&s.snapshotHash===m.snapshotHash&&s.vault===m.vault&&s.status===0&&s.vaultBalanceRaw==='0'&&s.paymentProof===Z&&s.deliveryDigest===Z&&s.reviewProof===Z&&s.refundProof===Z&&s.refundRequested===false&&s.refundArmed===false&&h.test(s.blockHash)&&Number(s.timestamp)>Number(b.payUntil)&&now-s.timestamp<=120,'unpaid verified expiry only');
  proof={...core,kind:'registered_expired_unpaid',status:'Unpaid',orderKey:m.orderKey,snapshotHash:m.snapshotHash,vault:m.vault,manifestDigest:m.digest,vaultCodeHash:m.vaultCodeHash,termsVerified:true,blockHash:s.blockHash,blockNumber:String(s.blockNumber),timestamp:String(s.timestamp)};
 }else{
  must(ctx.state==='reserved'&&!ctx.manifest&&!ctx.signature&&!ctx.previous?.registered,'unfrozen only');
  const key=keccak256(toHex('SIDUO:MALL:MIXED:ORDER:4:'+ctx.orderId));
  if(ctx.permit)must(ctx.permit.orderKey===key,'deterministic original key');
  const tips=await Promise.all(nodes.map(async n=>{must(await n.request('eth_chainId',[])==='0x38','chain');return n.request('eth_getBlockByNumber',['finalized',false])}));
  const bn=toHex(tips.map(t=>BigInt(t.number)).reduce((a,b)=>a<b?a:b));
  const blocks=await Promise.all(nodes.map(n=>n.request('eth_getBlockByNumber',[bn,false])));
  must(blocks[0].hash===blocks[1].hash&&blocks[0].timestamp===blocks[1].timestamp,'canonical common block');
  const timestamp=Number(BigInt(blocks[0].timestamp));must(timestamp>Number(b.payUntil)&&timestamp<=now&&now-timestamp<=120,'finalized expiry');
  const absence=await Promise.all(nodes.map(async n=>{
   must(keccak256(await n.request('eth_getCode',[route.registry,bn]))===route.registryCodeHash&&keccak256(await n.request('eth_getCode',[route.token,bn]))===route.tokenCodeHash,'code pins');
   const v=decodeFunctionResult({abi:R,functionName:'invoices',data:await n.request('eth_call',[{to:route.registry,data:encodeFunctionData({abi:R,functionName:'invoices',args:[key]})},bn])});
   must(String(v).toLowerCase()===A0&&(await n.request('eth_getBlockByNumber',[bn,false])).hash===blocks[0].hash,'original registration absent');return true
  }));must(absence.every(Boolean),'absence');
  proof={...core,kind:'unfrozen_expired_unpaid',status:'Unregistered',orderKey:key,vault:A0,blockHash:blocks[0].hash,blockNumber:String(BigInt(bn)),timestamp:String(timestamp)};
 }
 proof.evidenceDigest=keccak256(toHex(JSON.stringify(['SIDUO:MALL:MIXED:EXPIRY:4',proof])));return proof;
}
export async function runMixedExpiryPass({enabled=false,rpc,...deps}){
 if(enabled!==true)return {status:'closed',released:0,pending:0,executionAllowed:false};
 const rows=await rpc('observer_expiry_worklist_v4',[]);
 must(Array.isArray(rows)&&rows.length<=25,'bounded queue');let released=0,pending=0;
 for(const row of rows){try{const ctx=await rpc('observer_context_v4',[row.orderId]);const proof=await proveMixedExpiry({ctx,...deps});const s=await rpc('observer_expire_unpaid_v4',[row.orderId,proof]);if(['recorded_candidate','existing'].includes(s))released++;else pending++;}catch{pending++}}
 return {status:'checked_candidate',released,pending,executionAllowed:false};
}
