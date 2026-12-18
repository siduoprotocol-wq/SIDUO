import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMainnetInspection} from './mainnet-inspection.mjs';
const origin='https://siduoprotocol.com';
const member='0x'+'1'.repeat(40);
const recipient='0x'+'2'.repeat(40);
const args={origin,sessionToken:'member',instructionId:'a1234567-1234-1234-1234-123456789abc',txHash:'0x'+'f'.repeat(64)};
const target={origin,endpoint:'https://iboscmmfdiqrmahbeeqg.supabase.co'};
test('production origin and project must match with explicit switch',async()=>{
  for(const config of [{shopTarget:target},{enabled:'enabled',shopTarget:{...target,endpoint:'https://example.test'}}])
    assert.deepEqual(await createMainnetInspection(config)(args),{state:'disabled'});
});
test('member and destination are resolved on server; no reads for unauthorized requests',async()=>{
  let reads=0;
  const run=createMainnetInspection({
    enabled:'enabled',shopTarget:target,
    verifyMember:async token=>token==='member'?member:null,
    getActiveInstruction:async (id,wallet)=>id===args.instructionId&&wallet===member?{memberWallet:member,recipient}:null,
    readRpc:()=>{},
    inspect:async input=>{reads++; assert.deepEqual(input,{memberWallet:member,recipient,txHash:args.txHash}); return {state:'pending'};}
  });
  assert.deepEqual(await run({...args,origin:'https://staging.siduoprotocol.com'}),{state:'disabled'});
  assert.deepEqual(await run({...args,sessionToken:'admin'}),{state:'not_authorized'});
  assert.deepEqual(await run({...args,instructionId:'a1234567-1234-1234-1234-123456789abd'}),{state:'not_authorized'});
  assert.equal(reads,0);
  assert.deepEqual(await run({...args,recipient:'overridden',memberWallet:'spoofed'}),{state:'pending'});
  assert.equal(reads,1);
});
