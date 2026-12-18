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
 create table siduo_member_internal.referral_issues(invite_id uuid primary key,registration_id uuid);
 grant usage on schema siduo_member_internal to authenticated,service_role;`);
 await db.exec(readFileSync(__dirname+'/approval-queue.sql','utf8'));
 const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
 const addr=n=>'0x'+String(n).padStart(40,'0');
 const q=(s,p=[])=>db.query(s,p);
 for(const n of [10,11,12])await q('insert into registration_invites values($1)',[id(n)]);
 for(const [n,i,w] of [[1,null,1],[2,10,2],[3,11,3],[4,12,1],[5,10,5]])
   await q('insert into registrations values($1,$2,$3,56,$4)',[id(n),i===null?null:id(i),n===1?'approved':'pending',addr(w)]);
 await q('insert into siduo_member_internal.referral_issues values($1,$2),($3,$2)',[id(10),id(1),id(12)]);
 const rows=async()=>(await q('select invitee_id,inviter_id from siduo_member_internal.referral_approval_queue')).rows;
 const approve=n=>q("update registrations set status='approved' where id=$1",[id(n)]);
 assert.equal((await rows()).length,0);
 await db.exec('begin'); await approve(2); assert.equal((await rows()).length,1); await db.exec('rollback');
 assert.equal((await rows()).length,0);
 await approve(2);await approve(2);await approve(3);await approve(4);await approve(5);
 assert.deepEqual(await rows(),[{invitee_id:id(2),inviter_id:id(1)}]);
 for(const role of ['authenticated','service_role']){
 await db.exec('set role '+role);
 await assert.rejects(q('select * from siduo_member_internal.referral_approval_queue'),/permission denied/);
 await db.exec('reset role');
 }
 console.log('PASS: only eligible new approval, same-transaction rollback, replay/reused invite deduplication, missing link/self-invite exclusions and no direct client read');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
