import {verifyStageBatchReceipt} from "./stage-batch-receipt.mjs";
export async function verifyTests(verify){
  const A=x=>"0x"+x.repeat(40),H=x=>"0x"+x.repeat(64), W=x=>x.slice(2).padStart(64,"0");
  const payer=A("1"),recipient=A("2"),token=A("3"),txHash=H("a"),bh=H("b"),block="0x65",raw="a".padStart(64,"0");
  const batch={chain:97,token,payer,recipient,amountRaw:"10",afterBlock:"100",dispatchedAt:"2026-12-19T00:00:00Z",paidAt:null,cancelledAt:null};
  const tx={hash:txHash,blockHash:bh,blockNumber:block,from:payer,to:token,input:"0xa9059cbb"+W(recipient)+raw,value:"0x0"};
  const log={address:token,removed:false,transactionHash:txHash,blockHash:bh,blockNumber:block,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+W(payer),"0x"+W(recipient)],data:"0x"+raw};
  const receipt={transactionHash:txHash,blockHash:bh,blockNumber:block,from:payer,to:token,status:"0x1",logs:[log]};
  const mock=(x={})=>async(m,a)=>({
    eth_chainId:x.chainId??"0x61",eth_getTransactionByHash:x.t===null?null:{...tx,...x.t},
    eth_getTransactionReceipt:x.r===null?null:{...receipt,...x.r},
    eth_getBlockByNumber:a[0]==="finalized"?(x.final===null?null:{number:block,hash:bh,...x.final}):{number:block,hash:bh,...x.canon}
  })[m];
  let count=0;function ok(b){if(!b)throw Error("test "+(count+1));count++;}
  const get=(x={},opts={})=>verify({txHash,batch,configuredTestToken:token,readRpc:mock(x),...opts});
  ok((await get())?.block==="101");
  ok((await get({final:{number:"0x66",hash:H("c")}}))?.amountRaw==="10");
  for(const x of [
    {chainId:"0x38"},{t:null},{r:null},{final:null},{final:{number:"0x64"}},{final:{hash:H("c")}},
    {canon:{hash:H("c")}},{t:{hash:H("c")}},{t:{input:"0xa9059cbb"+W(A("7"))+raw}},
    {t:{value:"0x1"}},{t:{from:A("4")}},{t:{to:A("4")}},{r:{status:"0x0"}},
    {r:{logs:[log,log]}},{r:{logs:[{...log,removed:true}]}},{r:{logs:[{...log,data:H("0")}]}},
    {r:{logs:[{...log,topics:[log.topics[0],log.topics[1],"0x"+W(A("7"))]}]}}
  ])ok((await get(x))===null);
  for(const patch of [
    {dispatchedAt:null},{cancelledAt:"2026-12-19T00:01:00Z"},{paidAt:"2026-12-19T00:01:00Z"},
    {afterBlock:"101"},{amountRaw:"0"},{chain:56},{token:A("4")}
  ])ok((await get({}, {batch:{...batch,...patch}}))===null);
  const so="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
  ok((await get({}, {batch:{...batch,token:so},configuredTestToken:so}))===null);
  ok((await get({}, {configuredTestToken:null}))===null);
  ok((await get({}, {txHash:"0x123"}))===null);
  return count;
}
console.log("PASS: "+await verifyTests(verifyStageBatchReceipt));
