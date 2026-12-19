import * as policy from "./policy.mjs";
export function check({referralPayoutProgress: p,selectReferralPayout: s}) {
 const a=(id, amountRaw, status="approved")=>({id,amountRaw,status});
 let count=0; function ok(v){if(!v)throw Error("test "+count);count++;}
 function throws(f){try{f();return false;}catch{return true;}}
 ok(p([a("a","20")]).state==="threshold_unset");
 ok(p([a("a","20")]).pendingRaw==="20");
 ok(throws(()=>s([a("a","20")],null)));
 ok(p([a("a","20")],"30").remainingRaw==="10");
 ok(throws(()=>s([a("a","20")],"30")));
 ok(p([a("a","20"),a("b","10")],"30").state==="ready");
 ok(s([a("z","20"),a("b","10"),a("c","99","paid"),a("d",null)],"30").rewardIds.join()==="b,z");
 ok(s([a("a","20"),a("b","10")],"25").amountRaw==="30");
 ok(p([a("a","80","paid")],"30").remainingRaw==="30");
 ok(throws(()=>s([a("a","80","reserved"),a("b","31")],"30")));
 ok(throws(()=>p([a("a","1"),a("a","1")],"2")));
 ok(p([a("a","9007199254740993000000"),a("b","1")],"9007199254740993000001").state==="ready");
 ok(throws(()=>p([],"0")));
 ok(throws(()=>p([a("a","1e18")],"30")));
 ok(p([a("x",null)],"30").unpriced===1);
 return count;
}
console.log("PASS: "+check(policy));
