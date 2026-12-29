"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {PGlite}=require(process.env.PGLITE_PATH||"@electric-sql/pglite");
const sql=fs.readFileSync("supabase/releases/member-invitation-records-20261230/read-own-invitations.sql","utf8");
const rollback=fs.readFileSync("supabase/releases/member-invitation-records-20261230/rollback-read-own-invitations.sql","utf8");
const source=fs.readFileSync("portal/member/member-trade-rewards-20261222.js","utf8");
const page=fs.readFileSync("portal/member/index.html","utf8");
const model=source.match(/\/\/ BEGIN OWN-INVITATION-READ MODEL[\s\S]*?\/\/ END OWN-INVITATION-READ MODEL/)[0];
const read=source.match(/let inviteRead=0;[\s\S]*?el\("invite-history-refresh"\).onclick=readInvitations;/)[0];
const wallet=n=>"0x"+n.toString(16).padStart(40,"0");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const yesterday="2026-12-29T04:04:04Z";
(async()=>{
 const db=new PGlite();
 await db.exec(`
 CREATE SCHEMA siduo_member_internal; CREATE SCHEMA siduo_reward_credits;
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE public.registrations (id uuid primary key,wallet_address text,chain_id integer,status text,created_at timestamptz,invite_id uuid);
 CREATE TABLE siduo_member_internal.referral_issues(registration_id uuid,invite_id uuid unique);
 CREATE TABLE siduo_member_internal.reward_campaign_entries(id uuid primary key,kind text,registration_id uuid,qualifier_wallet text,recipient text,amount numeric(26,18),reported_at timestamptz, UNIQUE (kind,qualifier_wallet));
 CREATE TABLE siduo_reward_credits.grants(kind text,source_id uuid,registration_id uuid,beneficiary uuid,amount_raw numeric(78,0), UNIQUE(kind,registration_id), PRIMARY KEY(kind,source_id));
 `);
 await db.exec(rollback);
 await db.exec(`CREATE FUNCTION public.member_own_invitation_history(p_wallet text) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $f$ select siduo_member_internal.read_own_invitation_applications(p_wallet); $f$;
 REVOKE ALL ON FUNCTION siduo_member_internal.read_own_invitation_applications(text) FROM PUBLIC,anon,authenticated;
 REVOKE ALL ON FUNCTION public.member_own_invitation_history(text) FROM PUBLIC,anon,authenticated;
 GRANT USAGE ON SCHEMA siduo_member_internal TO service_role;
 GRANT EXECUTE ON FUNCTION siduo_member_internal.read_own_invitation_applications(text),public.member_own_invitation_history(text) TO service_role;`);
 await db.exec(sql);
 async function registration(n,status,invite=0,chain=56,timestamp=yesterday){
   await db.query('INSERT INTO public.registrations VALUES ($1,$2,$3,$4,$5,$6)',[id(n),wallet(n),chain,status,timestamp,invite?id(invite):null]);
 }
 for(const [n,status,invite,chain,timestamp] of [
 [1,"approved",101],[2,"approved",0],[3,"pending",0],
 [10,"approved",101,56,"2026-12-29T10:00:00Z"],[11,"pending",101,56,"2026-12-29T09:00:00Z"],
 [12,"approved",101,56,"2026-12-29T08:00:00Z"],[13,"rejected",101,56,"2026-12-29T07:00:00Z"],
 [14,"approved",101,56,"2026-12-29T06:00:00Z"],[15,"approved",101,56,"2026-12-29T05:00:00Z"],
 [16,"approved",102],[17,"approved",101,1],[18,"approved",999],[19,"approved",101,56,"2026-12-29T03:00:00Z"]
 ])await registration(n,status,invite,chain,timestamp);
 await db.query('INSERT INTO siduo_member_internal.referral_issues VALUES ($1,$2),($3,$4)',[id(1),id(101),id(2),id(102)]);
 const entry=async(n,recipient=1,reported=null,amount="1.00")=>db.query('INSERT INTO siduo_member_internal.reward_campaign_entries VALUES($1,$2,$3,$4,$5,$6,$7)',[id(n+200),"invite",id(n),wallet(n),wallet(recipient),amount,reported]);
 const grant=async(n,beneficiary=1,amount="1000000000000000000")=>db.query('INSERT INTO siduo_reward_credits.grants VALUES($1,$2,$3,$4,$5)',["invite",id(n+200),id(n),id(beneficiary),amount]);
 await entry(10);await grant(10);
 await entry(12,1,null,"0.25");
 await entry(14,1,yesterday);
 await entry(15,1);await grant(15,2); // beneficiary mismatch must not count
 await entry(16,2);await grant(16,2);
 await entry(19,1);await grant(19,1,"2000000000000000000"); // amount mismatch must not count
 const rpc=async n=>(await db.query('SELECT public.member_own_invitation_history($1) AS rows',[wallet(n)])).rows[0].rows;
 // Exercise the actual public wrapper as the service role, and no other role.
 await db.exec('SET ROLE service_role');
 const rows=await rpc(1);
 assert.equal(rows.length,7);
 assert.deepEqual(rows.map(r=>r.wallet_mask),[10,11,12,13,14,15,19].map(n=>wallet(n).slice(0,6)+"…"+wallet(n).slice(-4)));
 assert.deepEqual(rows.map(r=>r.reward_state),["granted_credit_only","awaiting_review","awaiting_record","not_granted","historical_record_only","awaiting_record","awaiting_record"]);
 assert.equal(rows[0].reward_granted_raw,"1000000000000000000");
 assert.equal(rows[2].reward_expected_raw,"250000000000000000");
 assert.equal(rows[5].reward_granted_raw,null);
 assert.equal(rows[6].reward_granted_raw,null);
 assert.deepEqual(Object.keys(rows[0]).sort(),["application_at","status","wallet_mask","reward_state","reward_granted_raw","reward_expected_raw"].sort());
 assert(!JSON.stringify(rows).includes(wallet(10)));
 assert((await rpc(2)).every(r=>r.wallet_mask.endsWith("0010")));
 await assert.rejects(rpc(3),/MEMBER_REQUIRED/);
 await assert.rejects(rpc(999),/MEMBER_REQUIRED/);
 await assert.rejects(db.query("SELECT public.member_own_invitation_history('bad')"),/INVALID_MEMBER/);
 await db.exec('RESET ROLE; SET ROLE anon');
 await assert.rejects(rpc(1),/permission denied/);
 await db.exec('RESET ROLE; SET ROLE authenticated');
 await assert.rejects(rpc(1),/permission denied/);
 await db.exec('RESET ROLE');
 for(let i=1000;i<1055;i++) await registration(i,"approved",101,56,"2026-12-30T01:00:00Z");
 await db.exec('SET ROLE service_role');
 assert.equal((await rpc(1)).length,50);
 assert((await rpc(1)).every(r=>r.application_at.startsWith("2026-12-30")));
 await db.exec('RESET ROLE');
 // Actual frontend read function, mounted against the entry page's required IDs.
 for(const htmlId of ["invite-history","invite-history-list","invite-history-state","invite-history-refresh","memberPaneInvites"])assert(page.includes('id="'+htmlId+'"'));
 assert(page.includes('member-trade-rewards-20261222.js?v=own-invitations-20261230'));
 class Element{
   constructor(tag){this.tagName=tag;this.children=[];this.textContent="";this.disabled=false;}
   replaceChildren(...nodes){this.children=nodes;}
   append(...nodes){this.children.push(...nodes);}
 }
 const elements=Object.fromEntries(["invite-history-list","invite-history-state","invite-history-refresh"].map(k=>[k,new Element(k)]));
 let requests=[],mode="normal",changed=false,expired=false,release;
 const ctx=vm.createContext({el:k=>elements[k],document:{createElement:t=>new Element(t)},Date,Intl,
 session:"signed-session",eligible:true,deadline:Date.now()+60000,version:0,owner:wallet(1),
 async check(){},async post(route,body){requests.push([route,body]);if(mode==="old")return {rows:[{application_at:yesterday,status:"approved"}]};if(mode==="400")throw Error("bad response");if(mode==="401")throw Object.assign(Error("expired"),{status:401});if(mode==="late")return await new Promise(r=>release=r);return {rows};},changed:()=>changed=true,expired:()=>expired=true});
 const get=vm.runInContext(model+"\n"+read+"\n({parseOwnInvitations, readInvitations,setVersion(v){version=v;}})",ctx);
 // VM cross-realm objects: compare strings rather than prototypes.
 await elements["invite-history-refresh"].onclick();
 assert.equal(requests[0][0],"wallet-member");
 assert.equal(requests[0][1].action,"member_invitation_history");
 assert.equal(requests[0][1].session,"signed-session");
 assert.equal(elements["invite-history-list"].children.length,7);
 let card=elements["invite-history-list"].children[0];
 assert.equal(card.children[0].textContent,"0x0000…000a");
 assert.equal(card.children[1].textContent,"注册审核：已通过");
 assert.equal(card.children[2].textContent,"邀请奖励：已记账 · 1 SO 消费额度");
 assert.match(card.children[3].textContent,/2026\/12\/29 18:00:00（北京时间）/);
 assert.match(elements["invite-history-state"].textContent,/已通过 5 笔 · 待审核 1 笔/);
 assert.throws(()=>get.parseOwnInvitations([{...rows[0],wallet_mask:wallet(10)}]),/history wallet/);
 assert.throws(()=>get.parseOwnInvitations([{...rows[0],reward_granted_raw:"-1"}]),/history reward/);
 assert.throws(()=>get.parseOwnInvitations([{...rows[0],reward_state:"awaiting_record"}]),/history reward/);
 assert.throws(()=>get.parseOwnInvitations(Array(51).fill(rows[0])),/history/);
 mode="old";await get.readInvitations();assert.match(elements["invite-history-list"].children[0].children[0].textContent,/身份暂未同步/);
 mode="400";await get.readInvitations();assert.match(elements["invite-history-state"].textContent,/暂时无法读取/);
 assert.equal(elements["invite-history-refresh"].disabled,false);
 mode="401";await get.readInvitations();assert(expired);
 mode="late";const pending=get.readInvitations();await new Promise(r=>setImmediate(r));get.setVersion(1);release({rows});await pending;
 assert.equal(elements["invite-history-list"].children.length,0);
 ctx.session=undefined;mode="normal";let before=requests.length;await get.readInvitations();assert.equal(requests.length,before);
 // Rollback returns the old, still masked/no-wallet JSON shape, grants unchanged.
 await db.exec(rollback);
 await db.exec('SET ROLE service_role');
 const original=await rpc(1);assert.deepEqual(Object.keys(original[0]).sort(),["application_at","status"]);
 await db.exec('RESET ROLE; SET ROLE anon');await assert.rejects(rpc(1),/permission denied/);
 await db.close();
 console.log("PASS: isolated PostgreSQL (PGlite) real SQL, identity scope, service role-only ACL, grant attribution, owner separation, 50-row limit, exact rollback; frontend actual read model, masked rows, status/amount, Beijing time, stale response, old API, failure, expired session, malformed data.");
})().catch(e=>{console.error(e);process.exit(1)});
