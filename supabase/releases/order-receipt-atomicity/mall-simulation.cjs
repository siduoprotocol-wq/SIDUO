// Loaded only by the local test harness. The fixture reader never comes from the browser.
const {placeMerchant,reconcile}=require('./merchant.cjs');
exports.createSimulation=function(service,reader,listing,policy){
  const matches=item=>item.id===listing.id && item.updated_at===listing.updated_at;
  return {
    offer:item=>matches(item)?{price:listing.price,version:listing.version}:null,
    async execute(actor,item,operation,args){
      if(!matches(item))return null;
      const id=args.at(-1);
      if(operation==='sim_quote'){
        if(args[2]!==listing.version)return null;
        const q=await placeMerchant(service,listing,policy,actor,id,args[1]);
        return q?.state==='held'?q:null;
      }
      if(operation!=='sim_confirm')return null;
      const {rows:[h]}=await reader.query(`
        select verified_payment_intent as intent,chain_id,token,payer,recipient,
               buyer_total_raw::text amount,clock_timestamp()::text sent
          from siduo_checkout_receipts.order_holds
         where id=$1 and payer=$2 and listing_id=$3 and seller_id=$4
           and state='held' and expires_at>clock_timestamp()`,
        [id,actor,listing.id,listing.seller]);
      if(!h)return null;
      // A stable synthetic event per order makes concurrent retries converge.
      const state=await reconcile(service,id,{...h,state:'verified',chain:h.chain_id,
        tx:'0x'+id.replaceAll('-','').padStart(64,'0'),log:0});
      return state==='confirmed'?{state}:null;
    }
  };
};
