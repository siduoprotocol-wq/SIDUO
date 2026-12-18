import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import {recoverMessageAddress} from "npm:viem@2.58.13";
import {createHostedIncomingPreview,isHostedPreviewEnabled} from "../../releases/incoming-so/hosted-preview.mjs";

const env=(name:string)=>Deno.env.get(name);
const config={
 supabaseUrl:env("SUPABASE_URL"),
 mode:env("SIDUO_SHOP_INCOMING_PREVIEW"),
 member:env("SIDUO_SHOP_INCOMING_FIXTURE_MEMBER")?.toLowerCase(),
 admin:env("SIDUO_SHOP_INCOMING_FIXTURE_ADMIN")?.toLowerCase(),
};
const key=env("SUPABASE_SERVICE_ROLE_KEY")??env("SB_SECRET_KEY");
if(!isHostedPreviewEnabled(config)||!config.supabaseUrl||!key){
 Deno.serve(()=>new Response(null,{status:403}));
}else{
 const db=createClient(config.supabaseUrl,key,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(await createHostedIncomingPreview({...config,
  memberSecret:env("SIDUO_SHOP_MEMBER_SESSION_SECRET")??env("MEMBER_SESSION_SECRET"),
  adminSecret:env("SIDUO_SHOP_ADMIN_SESSION_SECRET")??env("MEMBER_SESSION_SECRET"),
  recover:({message,signature}:{message:string;signature:`0x${string}`})=>recoverMessageAddress({message,signature}),
  rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args),
 }));
}
