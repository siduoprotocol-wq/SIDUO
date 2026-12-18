export const SO_CONTRACT="0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f";
const urls=["https://bsc-dataseed-public.bnbchain.org","https://bsc-dataseed.bnbchain.org"];
const key=/^0x[a-f0-9]{40}$/;
export async function readMemberSo(wallet,fetcher=fetch){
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
