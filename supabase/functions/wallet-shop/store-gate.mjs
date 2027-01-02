import { readSo,withListingGate } from "./listing-gate.mjs";
export function withStoreGate(db,fetcher=fetch){
 const dispatchListings=withListingGate(db,fetcher);
 const makeRead=(args,op)=>({...args,p_op:op,p_args:[],p_nonce:crypto.randomUUID().replaceAll("-",""),p_issued_at:new Date().toISOString()});
 return async args=>{
  if(args.p_op.startsWith("store_")){
   if(args.p_op!=="store_open")return db.rpc("member_store_request",args);
   const target=await db.rpc("member_store_request",makeRead(args,"store_open_target"));
   if(target.error)return target;
   const cfg=target.data;
   if(cfg?.wallet!==args.p_actor||!Number.isSafeInteger(cfg?.revision)||!/^[1-9][0-9]{0,77}$/.test(cfg?.minimum_raw))
     return {error:{message:"STORE_CHAIN_UNAVAILABLE"}};
   const raw=await readSo(cfg.wallet,fetcher);
   if(raw===null)return {error:{message:"STORE_CHAIN_UNAVAILABLE"}};
   if(BigInt(raw)<BigInt(cfg.minimum_raw))return {error:{message:"STORE_SO_LOW"}};
   return db.rpc("member_store_request",{...args,p_args:[...args.p_args,cfg.revision,raw]});
  }
  // Keep the original primary member-dashboard authorization/nonce check.
  // Only its two independent authenticated read projections run in parallel.
  // Admin, quote, write, chain checks and all existing RPC validators stay untouched.
  if(args.p_op==="member_dashboard"){
   const base=await db.rpc("member_shop_request",args);
   if(base.error)return base;
   const [listings,store]=await Promise.all([
    db.rpc("member_listing_request",makeRead(args,"listing_member_view")),
    db.rpc("member_store_request",makeRead(args,"store_member_view"))
   ]);
   const withListings=listings.error?base:{data:{...base.data,listings:listings.data},error:null};
   return store.error?withListings:{data:{...withListings.data,store:store.data},error:null};
  }
  const base=await dispatchListings(args);
  if(base.error||!["member_dashboard","admin_dashboard"].includes(args.p_op))return base;
  const data=await db.rpc("member_store_request",makeRead(args,args.p_op==="admin_dashboard"?"store_admin_view":"store_member_view"));
  return data.error?base:{data:{...base.data,store:data.data},error:null};
 };
}
