import {test} from 'node:test';
import {createSoReferencePrice} from './reference-price.mjs';
async function validate(make,assert){
 function fixture(){let row=null, active=true,audit=[];
  const service=make({loadCurrent:async()=>row,resolveSession:async session=>session==="server-super"?{active:true,role:"super_admin",wallet:"0x"+"A".repeat(40)}:session==="server-admin"?{active:true,role:"admin",wallet:"0x"+"B".repeat(40)}:null,
   commitIfAuthorized:async x=>{if(!active)return {status:"forbidden"};if(x.expectedVersion!==(row?.version??"0"))return{status:"conflict"};const before=row;row={version:(BigInt(x.expectedVersion)+1n).toString(),price:x.price,updatedAt:x.updatedAt,privateAdmin:x.actorWallet};audit.push({before,x});return{status:"stored",record:row}},
   now:()=>new Date("2026-12-19T02:21:00+08:00")});
  return {service,audit,revoke:()=>{active=false}};
 }
 const check=(b,m)=>{if(!b)throw Error(m)};
 const err=async(p,e)=>{let actual;try{await p}catch(x){actual=x.message}check(actual===e,`expected ${e}, got ${actual}`)};
 const {service:s,audit,revoke}=fixture();
 check((await s.read()).status==="unavailable","empty");
 check((await s.read("0")).status==="unchanged","empty version");
 await err(s.set("server-admin",{price:"1",expectedVersion:"0",role:"super_admin"}),"SUPER_ADMIN_REQUIRED");
 await err(s.set({role:"super_admin",active:true},{price:"1",expectedVersion:"0"}),"SUPER_ADMIN_REQUIRED");
 for(const bad of ["0","0.000","1e-3"," 0.1","1\n",".1","1.1234567890123",0.1]) await err(s.set("server-super",{price:bad,expectedVersion:"0"}),"INVALID_PRICE");
 const initial=await s.set("server-super",{price:"0.123456789120",expectedVersion:"0",updatedAt:"bogus"});
 check(initial.price==="0.12345678912"&&initial.source==="platform_admin"&&initial.quote==="USDT"&&initial.updatedAt==="2026-12-18T18:21:00.000Z"&&!("privateAdmin" in initial),"exact, server-timestamped public view");
 check((await s.read("1")).status==="unchanged","conditional poll");
 await err(s.set("server-super",{price:"1",expectedVersion:"0"}),"PRICE_CHANGED");
 const outcomes=await Promise.allSettled([s.set("server-super",{price:"2",expectedVersion:"1"}),s.set("server-super",{price:"3",expectedVersion:"1"})]);
 check(outcomes.filter(x=>x.status==="fulfilled").length===1&&outcomes.some(x=>x.reason?.message==="PRICE_CHANGED"),"concurrency CAS");
 check((await s.read("1")).version==="2"&&audit.length===2,"real revision refresh and audit");
 revoke(); await err(s.set("server-super",{price:"4",expectedVersion:"2"}),"SUPER_ADMIN_REQUIRED");
 check((await s.read()).version==="2"&&audit.length===2,"no mutation after revocation");
 return "PASS: empty and revision poll, forgery/revocation, 7 invalid decimals, exact roundtrip and server metadata, stale and concurrent updates, no wallet identity in reader payload";
}
test('contract cases',()=>validate(createSoReferencePrice));
