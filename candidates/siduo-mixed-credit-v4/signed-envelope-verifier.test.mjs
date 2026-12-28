import test from 'node:test';import assert from 'node:assert/strict';import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';import {keccak256} from 'viem';import {verifySignedEnvelope} from './signed-envelope-verifier.mjs';
// Random ephemeral test-only identity; never saved, printed, funded or broadcast.
const account=privateKeyToAccount(generatePrivateKey()),other=privateKeyToAccount(generatePrivateKey()),token='0x'+'1'.repeat(40),recipient='0x'+'2'.repeat(40);
const data='0xa9059cbb'+recipient.slice(2).padStart(64,'0')+'a'.padStart(64,'0');
const plan={chain:56,payer:account.address.toLowerCase(),token,recipient,amountRaw:'10',nonce:'1',data,value:'0x0',executionAllowed:false,jobId:'job-fixture',orderId:'order-fixture',snapshotHash:'fixture'};
const approvedGas={gasLimit:'60000',gasPrice:'1000000000',maxGasCostRaw:'60000000000000'};
const tx={type:'legacy',chainId:56,to:token,value:0n,nonce:1,data,gas:60000n,gasPrice:1000000000n};
async function signed(changes={},who=account){return who.signTransaction({...tx,...changes});}
test('actual ECDSA recovery and canonical raw signed transaction hash, offline only',async()=>{const bytes=await signed(),result=await verifySignedEnvelope({bytes,plan,approvedGas,expectedHash:keccak256(bytes)});assert.equal(result.payer,plan.payer);assert.equal(result.amountRaw,'10');assert.equal(result.hash,keccak256(bytes));assert.equal(result.executionAllowed,false);});
for(const [name,changes,who] of [['wrong signer',{},other],['different chain',{chainId:97}],['different token',{to:recipient}],['different nonce',{nonce:2}],['native value',{value:1n}],['changed amount',{data:data.slice(0,-1)+'b'}],['changed recipient',{data:'0xa9059cbb'+'3'.repeat(40).padStart(64,'0')+'a'.padStart(64,'0')}],['unapproved gas price',{gasPrice:1000000001n}],['unapproved gas limit',{gas:60001n}],['unprotected chain',{chainId:undefined}],['typed envelope',{type:'eip2930',accessList:[]}]]){
 test(name,async()=>{const bytes=await signed(changes,who);await assert.rejects(verifySignedEnvelope({bytes,plan,approvedGas}));});
}
test('hash mismatch',async()=>await assert.rejects(verifySignedEnvelope({bytes:await signed(),plan,approvedGas,expectedHash:'0x'+'a'.repeat(64)})));
test('approval gas cap',async()=>await assert.rejects(verifySignedEnvelope({bytes:await signed(),plan,approvedGas:{...approvedGas,maxGasCostRaw:'1'}})));
test('malformed unsigned bytes',async()=>await assert.rejects(verifySignedEnvelope({bytes:'0x1234',plan,approvedGas})));
test('live execution refused',async()=>await assert.rejects(verifySignedEnvelope({bytes:await signed(),plan:{...plan,executionAllowed:true},approvedGas})));
test('tampered plan amount cannot justify unchanged calldata',async()=>await assert.rejects(verifySignedEnvelope({bytes:await signed(),plan:{...plan,amountRaw:'11'},approvedGas})));
