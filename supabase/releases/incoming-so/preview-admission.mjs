// Bind only to the staged Supabase server's private service-role RPC adapter.
export function createIncomingPreviewAdmission({rpc}={}){
 if(typeof rpc!=="function")throw Error("INCOMING_RATE_LIMIT_CONFIG");
 return async ({actor,operation})=>{
  const result=await rpc("incoming_so_preview_admit",{p_actor:actor,p_operation:operation});
  if(result?.error||typeof result?.data!=="boolean")throw Error("INCOMING_RATE_LIMIT_UNAVAILABLE");
  return result.data;
 };
}
