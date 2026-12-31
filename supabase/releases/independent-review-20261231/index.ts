// Uninstalled, hard-closed independent reviewer. No admin or payout authority.
import {createClient} from "jsr:@supabase/supabase-js@2.120.0";
import {recoverMessageAddress} from "npm:viem@2.45.0";
import {createIndependentReviewHandler} from "./handler.mjs";
const CLOSED_BUILD=true, origin="https://siduoprotocol.com", endpoint="https://iboscmmfdiqrmahbeeqg.supabase.co";
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
if(CLOSED_BUILD||Deno.env.get("SUPABASE_URL")!==endpoint||Deno.env.get("SIDUO_INDEPENDENT_REVIEW_V1")!=="enabled"||!key)Deno.serve(()=>new Response(null,{status:503,headers:{"Cache-Control":"no-store"}}));
else {const db=createClient(endpoint,key,{auth:{persistSession:false,autoRefreshToken:false}});Deno.serve(createIndependentReviewHandler({origin,db:(n:string,args:Record<string,unknown>)=>db.rpc(n,args),recoverAddress:recoverMessageAddress}));}
