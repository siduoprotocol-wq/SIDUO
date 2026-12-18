import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {appendFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {initdb,pg_ctl} from "@embedded-postgres/linux-x64";
import pg from "pg";

// All clients connect to a Unix socket in our own disposable directory. No TCP,
// environment connection strings, cloud credentials, deployed schemas or real orders.
const scratch=mkdtempSync(join(tmpdir(),"siduo-order-pg-"));
const data=join(scratch,"data"),socket=join(scratch,"socket"),port=55421;
const uuid=()=>crypto.randomUUID();
const times=["2026-12-18T01:00:00.000Z","2026-12-18T01:01:00.000Z","2026-12-18T01:15:00.000Z","2026-12-18T01:16:00.000Z"];
const run=(bin,args)=>execFileSync(bin,args,{encoding:"utf8",timeout:25000,env:{...process.env,LC_ALL:"C"}});
const clients=[];let started=false;
const open=async name=>{
 const c=new pg.Client({host:socket,port,database:"postgres",user:"checkout_lab",application_name:name,connectionTimeoutMillis:5000,statement_timeout:10000});
 clients.push(c);await c.connect();return c;
};
const q=async(c,s,p=[])=> (await c.query(s,p)).rows[0]?.v;
const stock=(c,id)=>q(c,"select stock v from siduo_checkout_lab.items where id=$1",[id]);
const item=(c,n)=>q(c,"insert into siduo_checkout_lab.items(stock,price_units) values($1,1250) returning id v",[n]);
const reserve=(c,id,buyer=uuid(),key=uuid(),when=times[0])=>q(c,"select siduo_checkout_lab.reserve($1,$2,$3,1,$4) v",[buyer,key,id,when]);
const expire=(c,id)=>q(c,"select siduo_checkout_lab.expire($1,$2) v",[id,times[2]]);
const receive=(c,id,receipt,when)=>q(c,"select siduo_checkout_lab.record_simulated_receipt($1,$2,1250,'SIM',$3) v",[id,receipt,when]);
async function waiting(observer,backendPid){
 for(let i=0;i<120;i++){
  const type=await q(observer,"select wait_event_type v from pg_stat_activity where pid=$1",[backendPid]);
  if(type==="Lock")return true;
  await delay(25);
 }
 return false;
}
try{
 mkdirSync(socket,{mode:0o700});
 run(initdb,["-D",data,"-U","checkout_lab","--auth-local=trust","--auth-host=reject","--no-locale","--encoding=UTF8"]);
 appendFileSync(join(data,"postgresql.conf"),`\nlisten_addresses = ''\nport = ${port}\nunix_socket_directories = '${socket}'\nunix_socket_permissions = 0700\nmax_connections = 50\n`);
 run(pg_ctl,["-D",data,"-l",join(scratch,"postgres.log"),"-w","start"]);started=true;
 const observer=await open("lab-observer");
 assert.equal((await observer.query("show listen_addresses")).rows[0].listen_addresses,"");
 const version=(await observer.query("show server_version")).rows[0].server_version;
 await observer.query(readFileSync(new URL("./checkout-lab.sql",import.meta.url),"utf8"));
 const workers=await Promise.all(Array.from({length:32},(_,i)=>open("lab-worker-"+i)));
 const pids=await Promise.all(workers.map(c=>q(c,"select pg_backend_pid() v")));
 assert.equal(new Set(pids).size,32);
 const single=await item(observer,1), blocker=await open("lab-transaction");
 await blocker.query("begin");
 await blocker.query("select stock from siduo_checkout_lab.items where id=$1 for update",[single]);
 const race=Promise.allSettled(workers.map(c=>reserve(c,single)));
 assert.equal(await waiting(observer,pids[0]),true);
 await blocker.query("commit");
 const all=await race;
 assert.equal(all.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(all.filter(r=>r.status==="rejected"&&r.reason.message==="CHECKOUT_UNAVAILABLE").length,31);
 assert.equal(await stock(observer,single),0);
 const winner=all.find(r=>r.status==="fulfilled").value;
 const releases=await Promise.all(workers.map(c=>expire(c,winner.id)));
 assert.equal(releases.filter(Boolean).length,1);assert.equal(await stock(observer,single),1);

 const same=await item(observer,3),buyer=uuid(),key=uuid();
 const booking=await Promise.all(workers.map(c=>reserve(c,same,buyer,key)));
 assert.equal(new Set(booking.map(x=>x.id)).size,1);assert.equal(await stock(observer,same),2);
 const order=booking[0].id,receipt=uuid();
 const confirmations=await Promise.all(workers.map(c=>receive(c,order,receipt,times[1])));
 assert.ok(confirmations.every(x=>x==="confirmed"));
 assert.equal(await q(observer,"select count(*)::int v from siduo_checkout_lab.simulated_receipts where order_id=$1",[order]),1);
 assert.equal(await expire(observer,order),false);assert.equal(await stock(observer,same),2);

 // Receipt gets the row lock before expiry; expiry sees the resulting confirmation.
 const A=workers[0],B=workers[1],fresh=await item(observer,1),freshOrder=await reserve(observer,fresh);
 await A.query("begin");
 assert.equal(await receive(A,freshOrder.id,uuid(),times[1]),"confirmed");
 const blockedExpiry=expire(B,freshOrder.id);
 assert.equal(await waiting(observer,pids[1]),true);
 await A.query("commit");
 assert.equal(await blockedExpiry,false);assert.equal(await stock(observer,fresh),0);

 // Invert the lock order: expiry wins, the late receipt cannot reclaim sold stock.
 const late=await item(observer,1),lateOrder=await reserve(observer,late);
 await A.query("begin");
 assert.equal(await expire(A,lateOrder.id),true);
 const blockedReceipt=receive(B,lateOrder.id,uuid(),times[3]);
 assert.equal(await waiting(observer,pids[1]),true);
 const nextBuyer=uuid(),nextKey=uuid();
 // Uncommitted returns are not sellable; a new request can retry after commit.
 await assert.rejects(reserve(workers[2],late,nextBuyer,nextKey,times[3]),/CHECKOUT_UNAVAILABLE/);
 await A.query("commit");
 assert.equal(await blockedReceipt,"needs_review");
 const next=await reserve(workers[2],late,nextBuyer,nextKey,times[3]);
 assert.equal(next.state,"reserved");assert.equal(await stock(observer,late),0);
 assert.equal(await q(observer,"select count(*)::int v from siduo_checkout_lab.orders where item_id=$1 and state='confirmed'",[late]),0);
 console.log("PASS PostgreSQL "+version+": 32 independent connections; one final-unit reservation, 31 rejected, one stock release, one duplicate receipt row, both receipt/expiry lock orders");
}finally{
 try{if(!started){try{console.error(readFileSync(join(scratch,"postgres.log"),"utf8"));}catch{}}await Promise.allSettled(clients.map(c=>c.end()));if(started)run(pg_ctl,["-D",data,"-m","immediate","-w","stop"]);}
 finally{rmSync(scratch,{recursive:true,force:true});}
}
