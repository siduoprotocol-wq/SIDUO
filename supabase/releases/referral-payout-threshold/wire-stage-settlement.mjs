import {readFile,writeFile} from "node:fs/promises";
const [source,destination]=process.argv.slice(2);
if(!source||!destination||source===destination)throw Error("Supply distinct input and output handler paths");
let code=await readFile(source,"utf8");
const once=(from,to)=>{
 if(code.split(from).length!==2)throw Error("Handler input changed: "+from);
 code=code.replace(from,to);
};
once('import { rewardSnapshot }','import { stageSettlementAdminRoute } from "./stage-settlement-admin-route.mjs";\nimport { rewardSnapshot }');
once('"reward_ledger_read","admin_reward_snapshot"','"reward_ledger_read","admin_reward_snapshot","stage_reward_receipt_confirm"');
once('    const rewardSnapshotAction=',`    const settlementAction=action==="stage_reward_receipt_confirm";
    if(settlementAction && !session)return fail(401);
    if(!settlementAction && body.stage_reward_receipt!==undefined)return fail(400);
    const rewardSnapshotAction=`);
once('if (receiptAction || rewardLedgerAction || checkoutReviewAction','if (settlementAction || receiptAction || rewardLedgerAction || checkoutReviewAction');
once('    if(rewardSnapshotAction){\n      const result=await rewardSnapshot',`    if(settlementAction){
      const settlement=await stageSettlementAdminRoute({
        origin,endpoint,verifiedActor:session?.actor,body,
        enabled:Deno.env.get("SIDUO_STAGE_REWARD_SETTLEMENT"),
        token:Deno.env.get("SIDUO_STAGE_REWARD_TEST_TOKEN"),
        rpcUrl:Deno.env.get("SIDUO_STAGE_REWARD_TESTNET_READ_RPC"),
        dbRpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args),
      });
      if(settlement.status===200)return success(settlement);
      if(settlement.status===202)return reply({result:settlement},202,origin);
      return fail(settlement.status);
    }
    if(rewardSnapshotAction){
      const result=await rewardSnapshot`);
await writeFile(destination,code);
