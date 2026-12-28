import assert from 'node:assert/strict';import fs from 'node:fs';import solc from 'solc';import ganache from 'ganache';import {createPublicClient,createWalletClient,custom,keccak256,encodeAbiParameters,toHex} from 'viem';
const input={language:'Solidity',sources:Object.fromEntries(['ScopedRewardAllowance.sol','Fixtures.sol'].map(f=>[f,{content:fs.readFileSync(f,'utf8')}])),settings:{optimizer:{enabled:true,runs:200},viaIR:true,evmVersion:'shanghai',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
const out=JSON.parse(solc.compile(JSON.stringify(input)));assert.ok(!out.errors?.some(x=>x.severity==='error'),JSON.stringify(out.errors));const contract=(f,n)=>out.contracts[f][n];
const provider=ganache.provider({chain:{chainId:56,hardfork:'shanghai'},wallet:{totalAccounts:6,defaultBalance:100},logging:{quiet:true}});const transport=custom(provider),chain={id:56,name:'Synthetic local BSC',nativeCurrency:{name:'mock',symbol:'MOCK',decimals:18},rpcUrls:{default:{http:['http://localhost.invalid']}}};
const pub=createPublicClient({chain,transport});const accounts=await provider.request({method:'eth_accounts',params:[]});const [source,reviewer,buyer,seller,worker,other]=accounts;const client=a=>createWalletClient({account:a,chain,transport});
async function deploy(c,args=[],actor=source){const hash=await client(actor).deployContract({abi:c.abi,bytecode:'0x'+c.evm.bytecode.object,args,gas:8000000n});const r=await pub.waitForTransactionReceipt({hash});assert.equal(r.status,'success');return r.contractAddress;}
async function write(c,address,functionName,args=[],actor=worker){const hash=await client(actor).writeContract({address,abi:c.abi,functionName,args,gas:1500000n});const tx=await pub.waitForTransactionReceipt({hash});assert.equal(tx.status,'success');return tx;}
async function read(c,address,functionName,args=[]){return pub.readContract({address,abi:c.abi,functionName,args})}
const t=contract('Fixtures.sol','MockSO'),reg=contract('Fixtures.sol','MockRegistry'),p=contract('ScopedRewardAllowance.sol','ScopedRewardAllowance');
let tests=0;const pass=n=>{tests++;console.log('PASS',n)};
try{
 const tok=await deploy(t),registry=await deploy(reg,[tok,reviewer]);const tokenHash=keccak256(await pub.getCode({address:tok})),registryHash=keccak256(await pub.getCode({address:registry}));
 await assert.rejects(deploy(p,[source,tok,registry,reviewer,'0x'+'1'.repeat(64),registryHash,10n,15n,20n]));pass('wrong immutable token code rejected');
 const payout=await deploy(p,[source,tok,registry,reviewer,tokenHash,registryHash,10n,15n,20n]);
 assert.equal(await read(p,payout,'paused'),true);assert.equal(await read(p,payout,'remainingBudget'),0n);assert.equal(await read(t,tok,'balanceOf',[payout]),0n);pass('closed by default, zero budget, no escrow');
 await assert.rejects(write(p,payout,'setPaused',[false],source));await assert.rejects(write(p,payout,'configureLimits',[10n,15n,20n,true],other));await assert.rejects(write(p,payout,'configureLimits',[11n,15n,20n,true],source));await write(p,payout,'configureLimits',[10n,15n,20n,true],source);pass('owner-only exact initial caps, no initial authority');
 const k=n=>keccak256(toHex('order'+n)),snap=keccak256(toHex('mixed snapshot')),h=keccak256(toHex('proof'));
 async function invoice(n,amount=10n,opts={}){const key=k(n);const recipient=opts.seller??seller;await write(reg,registry,'make',[key,buyer,recipient,snap],reviewer);const digest=await read(p,payout,'digest',[key,snap,recipient,amount]);await write(reg,registry,'fixtureState',[key,opts.status??3,h,h,opts.wrongReview?h:digest,opts.refund??false],reviewer);return {key,digest,amount}}
 await write(t,tok,'mint',[source,100n],source);await write(t,tok,'approve',[payout,20n],source);
 const first=await invoice(1);await assert.rejects(write(p,payout,'payApproved',[first.key,10n]));pass('paused prevents transfer despite allowance');
 await assert.rejects(write(p,payout,'setPaused',[false],other));await write(p,payout,'setPaused',[false],source);pass('only source wallet can activate');
 const d=await read(p,payout,'DOMAIN');assert.equal(first.digest,keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'},{type:'address'},{type:'address'},{type:'address'},{type:'address'},{type:'address'},{type:'bytes32'},{type:'bytes32'},{type:'address'},{type:'uint256'}],[d,56n,payout,source,tok,registry,reviewer,first.key,snap,seller,10n])));pass('exact review commitment binds contract and all terms');
 await assert.rejects(write(p,payout,'payApproved',[first.key,9n]));pass('wrong subsidy cannot transfer');
 await write(p,payout,'payApproved',[first.key,10n],worker);
 assert.equal(await read(t,tok,'balanceOf',[seller]),10n);assert.equal(await read(t,tok,'balanceOf',[source]),90n);assert.equal(await read(t,tok,'balanceOf',[payout]),0n);assert.equal(await read(t,tok,'allowance',[source,payout]),10n);pass('existing wallet direct transferFrom to exact seller, no deposit');
 await assert.rejects(write(p,payout,'payApproved',[first.key,10n]));pass('same order replay impossible');
 const ordinary=await invoice(2,1n,{wrongReview:true});await assert.rejects(write(p,payout,'payApproved',[ordinary.key,1n]));pass('ordinary review digest cannot release credits');
 const unpaid=await invoice(3,1n,{status:1});await assert.rejects(write(p,payout,'payApproved',[unpaid.key,1n]));pass('unsettled invoice denied');
 const refund=await invoice(4,1n,{refund:true});await assert.rejects(write(p,payout,'payApproved',[refund.key,1n]));pass('refund state denied');
 const self=await invoice(5,1n,{seller:source});await assert.rejects(write(p,payout,'payApproved',[self.key,1n]));pass('source as seller denied');
 const over=await invoice(6,11n);await assert.rejects(write(p,payout,'payApproved',[over.key,11n]));pass('per-order cap');
 const second=await invoice(7,6n);await assert.rejects(write(p,payout,'payApproved',[second.key,6n]));pass('Beijing daily cap');
 await provider.request({method:'evm_increaseTime',params:[86400]});await provider.request({method:'evm_mine',params:[]});
 await write(t,tok,'approve',[payout,0n],source);await assert.rejects(write(p,payout,'payApproved',[second.key,6n]));assert.equal(await read(p,payout,'paid',[second.key]),false);assert.equal(await read(p,payout,'cumulativePaid'),10n);pass('revocation stops payout, failure rolls back ledger');
 await write(t,tok,'approve',[payout,10n],source);await write(p,payout,'payApproved',[second.key,6n],worker);pass('next-day exact payout');
 const third=await invoice(8,5n);await assert.rejects(write(p,payout,'payApproved',[third.key,5n]));pass('bounded remaining budget');
 const fourth=await invoice(9,4n);await write(p,payout,'setPaused',[true],source);await assert.rejects(write(p,payout,'payApproved',[fourth.key,4n]));await write(p,payout,'setPaused',[false],source);await write(p,payout,'payApproved',[fourth.key,4n]);assert.equal(await read(p,payout,'cumulativePaid'),20n);assert.equal(await read(t,tok,'balanceOf',[seller]),20n);assert.equal(await read(t,tok,'balanceOf',[payout]),0n);pass('pause/resume, all payouts capped and exact');
 assert.equal(await read(p,payout,'remainingBudget'),0n);await assert.rejects(write(p,payout,'setBudget',[21n],source));await assert.rejects(write(p,payout,'setBudget',[20n],other));
 await provider.request({method:'evm_increaseTime',params:[86400]});await provider.request({method:'evm_mine',params:[]});await write(p,payout,'configureLimits',[5n,8n,20n,false],source);await write(t,tok,'approve',[payout,20n],source);const fifth=await invoice(10,5n);await write(p,payout,'payApproved',[fifth.key,5n]);assert.equal(await read(p,payout,'cumulativePaid'),25n);assert.equal(await read(p,payout,'remainingBudget'),15n);assert.equal(await read(t,tok,'balanceOf',[payout]),0n);pass('owner-only capped replenishment and revised per-order/day limits, no expiry or redeployment');
 console.log('TOTAL',tests,'actual local EVM checks; no external RPC, wallet, or mainnet transaction');
}finally{await provider.disconnect()}
