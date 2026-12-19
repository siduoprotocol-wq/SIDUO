import {settleStageReferral} from "./stage-receipt-settlement.mjs";
export async function test(settle){
 const A=n=>"0x"+n.repeat(40),H=n=>"0x"+n.repeat(64),actor=A("1"),token=A("2"),payer=A("3"),recipient=A("4");
 const id="00000000-0000-4000-8000-000000000001",txHash=H("a"),bh=H("b"),at="2026-12-19T00:00:00Z",block="0x65";
 const w=x=>x.slice(2).padStart(64,"0"),amount="a".padStart(64,"0");
 const b={id,token,chain:97,payer,recipient,amountRaw:"10",afterBlock:"100",dispatchedAt:at,cancelledAt:null,paidAt:null,txHash:null};
 const paid={...b,paidAt:at,txHash};
 let writes=0,reads=0,n=0;const ok=x=>{if(!x)throw Error("test "+(n+1));n++};
 const db={loadForActiveAdmin:async args=>{reads++;if(args.actor!==actor||args.batchId!==id)throw Error("identity");return b;},
   recordForActiveAdmin:async d=>{writes++;if(d.actor!==actor||d.batchId!==id||d.block!=="101")throw Error("write");return paid;}};
 const rpc=async m=>({
  eth_chainId:"0x61",eth_getBlockByNumber:{number:block,hash:bh},
  eth_getTransactionByHash:{hash:txHash,from:payer,to:token,value:"0x0",input:"0xa9059cbb"+w(recipient)+amount,blockHash:bh,blockNumber:block},
  eth_getTransactionReceipt:{transactionHash:txHash,from:payer,to:token,status:"0x1",blockHash:bh,blockNumber:block,logs:[{
    address:token,removed:false,transactionHash:txHash,blockHash:bh,blockNumber:block,
    topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+w(payer),"0x"+w(recipient)],data:"0x"+amount}]}
 })[m];
 const get=(x={})=>settle({origin:"https://staging.siduoprotocol.com",endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",verifiedActor:actor,body:{batchId:id,txHash},configuredTestToken:token,db,readRpc:rpc,...x});
 ok((await get({origin:"https://siduoprotocol.com"})).status===403);
 ok((await get({verifiedActor:null})).status===401);
 ok((await get({body:{batchId:id,txHash,actor}})).status===400);
 ok((await get({configuredTestToken:null})).status===503);
 ok(reads===0&&writes===0);
 ok((await get({db:{...db,loadForActiveAdmin:async()=>{throw Error("ADMIN_REQUIRED")}}})).status===403);
 ok((await get({db:{...db,loadForActiveAdmin:async()=>null}})).status===404);
 ok((await get({db:{...db,loadForActiveAdmin:async()=>({...b,chain:56})}})).status===409);
 ok((await get({db:{...db,loadForActiveAdmin:async()=>paid}})).state==="already_recorded");
 ok((await get({readRpc:async()=>{throw Error("rpc")}})).status===503);
 ok((await get({readRpc:async()=>null})).status===202);
 ok(writes===0);
 ok((await get()).state==="recorded");
 ok(writes===1);
 ok((await get({db:{...db,recordForActiveAdmin:async()=>{throw Error("ADMIN_REQUIRED")}}})).status===403);
 ok((await get({db:{...db,recordForActiveAdmin:async()=>b}})).status===503);
 ok((await get({db:{...db,recordForActiveAdmin:async()=>{throw Error("REFERRAL_RECEIPT_USED")}}})).status===409);
 let i=0;
 ok((await get({db:{loadForActiveAdmin:async()=>i++?paid:b,recordForActiveAdmin:async()=>{throw Error("REFERRAL_ALREADY_PAID")}}})).state==="already_recorded");
 return n;
}
console.log("PASS: "+await test(settleStageReferral));
