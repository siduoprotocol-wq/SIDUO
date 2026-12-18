const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
(async()=>{
const db=new PGlite();
try{
await db.exec(`create role anon;create role authenticated;create role service_role;
create schema siduo_member_internal;
create table public.registration_invites(id uuid primary key);
create table public.registrations(id uuid primary key,invite_id uuid,status text,chain_id integer,wallet_address text);
create table public.admin_wallets(wallet_address text,role text,is_active boolean);
create table siduo_member_internal.referral_issues(invite_id uuid primary key,registration_id uuid);
create table siduo_member_internal.referral_reward_intents(invitee_id uuid,invite_id uuid,inviter_id uuid,recipient_wallet text,amount_raw numeric,confirmed_at timestamptz,tx_hash text);`);
for(const f of ['approval-queue.sql','admin-ledger.sql'])await db.exec(readFileSync(__dirname+'/'+f,'utf8'));
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0'), addr=n=>'0x'+String(n).padStart(40,'0'),q=(s,p=[])=>db.query(s,p);
await q("insert into registrations values($1,null,'approved',56,$2)",[id(1),addr(1)]);
await q("insert into admin_wallets values($1,'admin',true),($2,'admin',false)",[addr(9),addr(8)]);
for(const n of [2,3,4,5]){
 await q('insert into registration_invites values($1)',[id(n+10)]);
 await q('insert into siduo_member_internal.referral_issues values($1,$2)',[id(n+10),id(1)]);
 await q("insert into registrations values($1,$2,'pending',56,$3)",[id(n),id(n+10),addr(n)]);
 await q("update registrations set status='approved' where id=$1",[id(n)]);
}
await q("insert into siduo_member_internal.referral_reward_intents values($1,$2,$3,$4,10,null,null),($5,$6,$3,$4,20,now(),'chainhash')",[id(3),id(13),id(1),addr(1),id(4),id(14)]);
await q("update registrations set status='rejected' where id=$1",[id(5)]);
const read=async (a,n,b=null,i=null)=>(await q('select * from public.admin_referral_award_page($1,$2,$3,$4)',[a,n,b,i])).rows;
await db.exec('set role authenticated');await assert.rejects(read(addr(9),10),/permission denied/);await db.exec('reset role');
await db.exec('set role service_role');
await assert.rejects(read(addr(8),10),/ADMIN_REQUIRED/);
await assert.rejects(read(addr(9),51),/REFERRAL_PAGE_INPUT/);
const first=await read(addr(9),2), second=await read(addr(9),2,first[1].queued_at,first[1].invitee_id);
const rows=[...first,...second];assert.equal(new Set(rows.map(x=>x.invitee_id)).size,4);
assert.deepEqual(rows.map(x=>x.state).sort(),['blocked','confirmed','pending','prepared']);
assert(rows.every(x=>x.recipient_wallet===addr(1)));
assert.equal(rows.find(x=>x.state==='pending').amount_raw,null);
console.log('PASS: scoped list, revoked admin and client denial, next page, pending/prepared/blocked/confirmed');
}finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
