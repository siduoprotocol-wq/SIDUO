// Isolated candidate: no exchange, settlement or wallet methods.
export function createSoReferencePrice({loadCurrent,resolveSession,commitIfAuthorized,now=()=>new Date()}) {
  const source="platform_admin";
  const decimal=value=>{
    if(typeof value!=="string" || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,12})?$(?![\s\S])/.test(value))throw Error("INVALID_PRICE");
    let [whole,part=""]=value.split(".");
    part=part.replace(/0+$/,"");
    if(whole==="0"&&!part)throw Error("INVALID_PRICE");
    return whole+(part?"."+part:"");
  };
  const version=x=>typeof x==="string"&&/^(0|[1-9]\d{0,19})$(?![\s\S])/.test(x);
  const wallet=x=>typeof x==="string"&&/^0x[0-9a-f]{40}$(?![\s\S])/i.test(x)&&!/^0x0{40}$/i.test(x);
  const publicView=row=>{
    if(!row)return {status:"unavailable",source,base:"SO",quote:"USDT",version:"0",price:null,updatedAt:null};
    if(!version(row.version)||row.version==="0"||typeof row.updatedAt!=="string"||!Number.isFinite(Date.parse(row.updatedAt))||decimal(row.price)!==row.price) throw Error("PRICE_STORE_INVALID");
    return {status:"current",source,base:"SO",quote:"USDT",version:row.version,price:row.price,updatedAt:new Date(row.updatedAt).toISOString()};
  };
  return Object.freeze({
    async read(afterVersion=null){
      if(afterVersion!==null&&!version(afterVersion))throw Error("INVALID_VERSION");
      const view=publicView(await loadCurrent());
      return afterVersion===view.version?{status:"unchanged",version:view.version}:view;
    },
    async set(session,request){
      const actor=await resolveSession(session);
      if(actor?.active!==true||actor?.role!=="super_admin"||!wallet(actor.wallet))throw Error("SUPER_ADMIN_REQUIRED");
      const price=decimal(request?.price), expectedVersion=request?.expectedVersion;
      if(!version(expectedVersion))throw Error("INVALID_VERSION");
      const updatedAt=now().toISOString();
      // The repository must re-check actor permission and compare-and-set within one transaction,
      // persisting timestamp, actor and previous value with an audit entry.
      const result=await commitIfAuthorized({expectedVersion,price,updatedAt,actorWallet:actor.wallet.toLowerCase(),requiredRole:"super_admin"});
      if(result?.status==="forbidden")throw Error("SUPER_ADMIN_REQUIRED");
      if(result?.status==="conflict")throw Error("PRICE_CHANGED");
      if(result?.status!=="stored"||result.record?.price!==price||result.record?.version!==(BigInt(expectedVersion)+1n).toString())throw Error("PRICE_STORE_INVALID");
      return publicView(result.record);
    }
  });
}
