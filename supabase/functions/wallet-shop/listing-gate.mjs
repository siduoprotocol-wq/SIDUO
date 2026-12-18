export const SO_CONTRACT="0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f";
const urls=["https://bsc-dataseed-public.bnbchain.org","https://bsc-dataseed.bnbchain.org"];
const key=/^0x[a-f0-9]{40}$/;
export async function readSo(wallet,fetcher=fetch){
 if(!key.test(wallet))return null;
 const call={jsonrpc:"2.0",id:1,method:"eth_call",params:[{to:SO_CONTRACT,data:"0x70a08231"+wallet.slice(2).padStart(64,"0")},"latest"]};
 for(const url of urls){
  try{
   const out=await fetcher(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(call),signal:AbortSignal.timeout(3500),redirect:"error"});
   if(!out.ok)continue;
   const v=await out.json();
   if(v?.id===1&&v.jsonrpc==="2.0"&&!v.error&&/^0x[a-fA-F0-9]{64}$/.test(v.result))return BigInt(v.result).toString();
  }catch{}
 }
 return null;
}
export function withListingGate(db,fetcher=fetch){
 return async args=>{
  if(args.p_op.startsWith("listing_")){
   const isSave=args.p_op==="listing_save",needs=isSave||(args.p_op==="listing_review"&&args.p_args[2]==="approved");
   if(!needs)return db.rpc("member_listing_request",args);
   const target=await db.rpc("member_listing_request",{
    ...args,p_op:isSave?"listing_gate_member_target":"listing_gate_admin_target",
    p_args:isSave?[]:args.p_args.slice(0,2),p_nonce:crypto.randomUUID().replaceAll("-",""),
   });
   if(target.error)return target;
   const cfg=target.data;
   if(!cfg||!/^[1-9][0-9]{0,77}$/.test(cfg.minimum_raw)||!Number.isSafeInteger(cfg.revision))return {error:{message:"LISTING_CHAIN_UNAVAILABLE"}};
   const raw=await readSo(cfg.wallet,fetcher);
   if(raw===null)return {error:{message:"LISTING_CHAIN_UNAVAILABLE"}};
   if(BigInt(raw)<BigInt(cfg.minimum_raw))return {error:{message:"LISTING_SO_LOW"}};
   return db.rpc("member_listing_request",{...args,p_args:[...args.p_args,cfg.revision,raw]});
  }
  const base=await db.rpc("member_shop_request",args);
  if(base.error||!["admin_dashboard","member_dashboard"].includes(args.p_op))return base;
  const listings=await db.rpc("member_listing_request",{
   ...args,p_op:args.p_op==="admin_dashboard"?"listing_admin_view":"listing_member_view",
   p_nonce:crypto.randomUUID().replaceAll("-",""),p_issued_at:new Date().toISOString(),
  });
  return listings.error?base:{data:{...base.data,listings:listings.data},error:null};
 };
}
