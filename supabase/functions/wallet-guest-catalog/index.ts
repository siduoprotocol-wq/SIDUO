import {createClient} from 'jsr:@supabase/supabase-js@2.120.0';
import {createAdminSessions} from './admin-session.mjs';
import {createReviewSessions} from './review-session.mjs';
import {guestCatalogHandler} from './handler.mjs';
const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co',origin='https://siduoprotocol.com';
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??Deno.env.get('SB_SECRET_KEY');
const [memberSession,adminSession]=await Promise.all([
 createAdminSessions(Deno.env.get('SIDUO_SHOP_MEMBER_SESSION_SECRET')??Deno.env.get('MEMBER_SESSION_SECRET'),origin,endpoint,Date.now,'member'),
 createReviewSessions(Deno.env.get('SIDUO_MEMBER_ADMIN_SESSION_SECRET')??Deno.env.get('MEMBER_SESSION_SECRET'),origin,endpoint)
]);
if(Deno.env.get('SUPABASE_URL')!==endpoint||!key||!memberSession||!adminSession)Deno.serve(()=>new Response(null,{status:503}));
else {const db=createClient(endpoint,key,{auth:{persistSession:false,autoRefreshToken:false}});Deno.serve(guestCatalogHandler({origin,db:(n:string,a:Record<string,unknown>)=>db.rpc(n,a),memberSession,adminSession}));}
