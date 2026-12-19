import {createHash} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";

function replace(source,from,to) {
  if(source.split(from).length!==2)throw Error("Unexpected handler source");
  return source.replace(from,()=>to);
}
export function wireMember(source) {
  source=replace(source,'import { priceStage','import { rewardSnapshot } from "./reward-snapshot-stage.mjs";\nimport { priceStage');
  source=replace(source,'||body.action==="member_reference_price";','||body.action==="member_reference_price"||body.action==="member_reward_snapshot";');
  return replace(source,'      if(body.action==="member_reference_price"){',`      if(body.action==="member_reward_snapshot"){
        const result=await rewardSnapshot({origin,endpoint:url,mode:"member",verifiedActor:user,recipient:undefined,rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args)});
        return result.status===200?reply(result.result,200,origin):fail(result.status);
      }
      if(body.action==="member_reference_price"){`);
}
export function wireAdmin(source) {
  source=replace(source,'import { checkoutReviewRead','import { rewardSnapshot } from "./reward-snapshot-stage.mjs";\nimport { checkoutReviewRead');
  source=replace(source,'"reward_ledger_read","checkout_review_read"','"reward_ledger_read","admin_reward_snapshot","checkout_review_read"');
  source=replace(source,'    const checkoutReviewAction=',`    const rewardSnapshotAction=action==="admin_reward_snapshot";
    if(rewardSnapshotAction){
      if(!session)return fail(401);
      if(Object.keys(body).some(k=>!["admin","action","id","applicant","session","operation_nonce"].includes(k)))return fail(400);
    }
    const checkoutReviewAction=`);
  source=replace(source,'action === "member_so_balance" ? (id', '(action === "member_so_balance" || rewardSnapshotAction) ? (id');
  return replace(source,'    if(checkoutReviewAction){\n      const result=',`    if(rewardSnapshotAction){
      const result=await rewardSnapshot({origin,endpoint,mode:"admin",verifiedActor:session?.actor,recipient:applicant,rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args)});
      return result.status===200?success(result.result):fail(result.status);
    }
    if(checkoutReviewAction){
      const result=`);
}
const expected={member:"0ebb282a6117553c0a0d74475dc2025be34236f42704497ca75e1e1665325adc",admin:"927a59af31219383aa918bdd96c8e404d2f7c8f6f173cd98e5187ae7ecc97219"};
export async function build(baseDir,outputDir) {
  const sources={};
  for(const name of ["member","admin"]){
    sources[name]=await readFile(join(baseDir,"wallet-"+name,"handler.ts"),"utf8");
    if(createHash("sha256").update(sources[name]).digest("hex")!==expected[name])throw Error("Baseline changed: wallet-"+name);
  }
  const route=await readFile(new URL("./reward-snapshot-stage.mjs",import.meta.url));
  for(const [name,fn] of [["member",wireMember],["admin",wireAdmin]]){
    const target=join(outputDir,"wallet-"+name);
    await writeFile(join(target,"handler.ts"),fn(sources[name]));
    await writeFile(join(target,"reward-snapshot-stage.mjs"),route);
  }
}
