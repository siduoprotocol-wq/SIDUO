import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const SOURCE_SHA='3aae587afbc4b5bc642283f9e0c8645f1e09852816c20dd4689bddb6aa818165';
export function wire(source,expectedSha){
 if(!/^[0-9a-f]{64}$/.test(expectedSha)||createHash('sha256').update(source).digest('hex')!==expectedSha)throw Error('Unreviewed handler source; stop before building');
 function once(anchor,next){
   if(source.split(anchor).length!==2)throw Error('Handler anchor changed');
   source=source.replace(anchor,next);
 }
 once('import { priceStage,','import { checkoutReviewRead } from "./checkout-review-route.mjs";\nimport { priceStage,');
 once('"reward_ledger_read","reference_price_read"','"reward_ledger_read","checkout_review_read","reference_price_read"');
 once('    const priceAction=','    const checkoutReviewAction=action==="checkout_review_read";\n    if(checkoutReviewAction){\n      if(!session)return fail(401);\n      if(Object.keys(body).some(k=>!["admin","action","id","applicant","session","operation_nonce","checkout_review_page"].includes(k)))return fail(400);\n    }else if(body.checkout_review_page!==undefined)return fail(400);\n    const priceAction=');
 once('if (receiptAction || rewardLedgerAction || priceAction','if (receiptAction || rewardLedgerAction || checkoutReviewAction || priceAction');
 once('    if(rewardLedgerAction){\n      const list=','    if(checkoutReviewAction){\n      const result=await checkoutReviewRead({origin,endpoint,verifiedActor:session?.actor,page:body.checkout_review_page,rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args)});\n      return result.status===200?success(result.result):fail(result.status);\n    }\n    if(rewardLedgerAction){\n      const list=');
 return source;
}
if(process.argv[1]&&process.argv[1].endsWith('wire-checkout-review.mjs')){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: node wire-checkout-review.mjs <reviewed handler file> <candidate output file>');
 writeFileSync(output,wire(readFileSync(input,'utf8'),SOURCE_SHA),{flag:'wx'});
}
