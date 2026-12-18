import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {inspectIncomingSO} from "./receipt.mjs";
const addr=x=>"0x"+x.repeat(40),hash=x=>"0x"+x.repeat(64);
const admin=addr("1"),member=addr("2"),first=addr("3"),second=addr("4"),tx=hash("5"),bh=hash("6");
const token="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f",transfer="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topic=x=>"0x"+"0".repeat(24)+x.slice(2);
const raw="123456789012345678901";
const db=new PGlite();
try {
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
  create table siduo_shop_private.signed_requests(actor text, nonce text, primary key(actor,nonce));
  create function siduo_shop_private.require_admin(actor text) returns void language plpgsql as $$
  begin if actor <> '${admin}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;`);
 for(const f of ["destination.sql","receipt-ledger.sql"]) await db.exec(await readFile(new URL(f,import.meta.url),"utf8"));
 let n=0;
 const change=(addr,rev)=>db.query("select public.incoming_so_destination_request($1,'incoming_destination_admin_set',$2,$3,clock_timestamp())",[admin,JSON.stringify([addr,rev]),String(++n).padStart(32,"0")]);
 const list=async a=>(await db.query("select public.incoming_so_admin_receipts($1) as items",[a])).rows[0].items;
 const record=async (p,rev)=>(await db.query("select public.incoming_so_record_verified($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10::double precision)) as state",
 [p.txHash,p.logIndex,p.token,p.from,p.to,rev,p.amountRaw,p.blockNumber,p.blockHash,p.blockTimestamp])).rows[0].state;
 await db.exec("set role authenticated");
 await assert.rejects(list(admin),/permission denied/);
 await db.exec("set role service_role");
 await assert.rejects(list(member),/ADMIN_REQUIRED/);
 assert.deepEqual(await list(admin),[]);
 await change(first,0);
 const timestamp="0x"+Math.floor(Date.now()/1000).toString(16);
 await change(second,1);
 const rpc=(tip,recipient=first)=>async (method,args)=>{
  if(method==="eth_chainId")return "0x38";
  if(method==="eth_getBlockByNumber")return args[0]==="finalized"?{number:tip,hash:hash("7")}:{number:"0x10",hash:bh,timestamp};
  if(method==="eth_getTransactionReceipt")return{transactionHash:tx,blockHash:bh,blockNumber:"0x10",status:"0x1",
    logs:[{address:token,topics:[transfer,topic(member),topic(recipient)],data:"0x"+BigInt(raw).toString(16).padStart(64,"0"),logIndex:"0x1",transactionHash:tx,blockHash:bh}]};
  throw Error("not a read");
 };
 const args={memberWallet:member,recipient:first,txHash:tx};
 assert.equal((await inspectIncomingSO(args,rpc("0xf"))).state,"pending");
 assert.equal((await inspectIncomingSO(args,rpc("0x11",second))).state,"not_matched");
 assert.deepEqual(await list(admin),[]);
 const proof=await inspectIncomingSO(args,rpc("0x11"));assert.equal(proof.state,"verified");
 await assert.rejects(record(proof,2),/INCOMING_RECEIPT_DESTINATION_MISMATCH/);
 assert.equal(await record(proof,1),"recorded");
 assert.equal(await record(proof,1),"already_recorded");
 await assert.rejects(record({...proof,amountRaw:"1"},1),/INCOMING_RECEIPT_CONFLICT/);
 await change(null,2);
 const rows=await list(admin);assert.equal(rows.length,1);assert.equal(rows[0].amount_raw,raw);
 assert.equal(rows[0].sender,member);assert.equal(rows[0].recipient,first);assert.equal(rows[0].status,"confirmed");
 await assert.rejects(db.exec("update siduo_shop_private.incoming_so_receipts set amount_raw=1"),/permission denied/);
 console.log("PASS pending/wrong wallet cannot reach ledger; rotated recipient verified; retries idempotent; conflicting proof rejected; admin-only read and no direct edits");
} finally {await db.close();}
