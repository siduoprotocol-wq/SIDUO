import fs from 'node:fs';import {keccak256,encodeFunctionData,decodeFunctionResult,parseAbi} from 'viem';
const p=JSON.parse(fs.readFileSync('allowance-deploy-plan.json')),data=fs.readFileSync('allowance-deploy-data.txt','utf8').trim(),compiled=JSON.parse(fs.readFileSync('allowance-compiled.json')),urls=['https://bsc-dataseed.bnbchain.org','https://bnb-mainnet.g.alchemy.com/public'];
const hex=n=>'0x'+n.toString(16);const lower=x=>String(x).toLowerCase();
async function rpc(u,m,params){const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params}),signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error(new URL(u).hostname+' HTTP'+r.status);const b=await r.json();if(!Object.hasOwn(b,'result'))throw Error(new URL(u).hostname+' '+m+' '+JSON.stringify(b.error).slice(0,200));return b.result;}
const owner=p.route.reviewer;const found=[process.argv[2]];if(!/^0x[0-9a-f]{64}$/.test(found[0]||''))throw Error('original hash required');
const heads=await Promise.all(urls.map(u=>rpc(u,'eth_getBlockByNumber',['finalized',false]))),stateBlock=hex(heads.map(h=>BigInt(h.number)).reduce((a,b)=>a<b?a:b));
const hash=found[0],abi=compiled.abi;
const observations=await Promise.all(urls.map(async url=>{
 const [chain,t,r,f]=await Promise.all([rpc(url,'eth_chainId',[]),rpc(url,'eth_getTransactionByHash',[hash]),rpc(url,'eth_getTransactionReceipt',[hash]),rpc(url,'eth_getBlockByNumber',['finalized',false])]);
 if(chain!=='0x38'||!t||!r||r.status!=='0x1'||!r.contractAddress||t.to!==null||lower(t.from)!==owner||lower(t.input)!==data||BigInt(t.value)!==0n||t.hash!==hash||r.transactionHash!==hash||r.blockHash!==t.blockHash||BigInt(f.number)<BigInt(r.blockNumber))throw Error('not finalized exact deployment');
 const address=lower(r.contractAddress),block=await rpc(url,'eth_getBlockByNumber',[r.blockNumber,false]);if(block.hash!==r.blockHash)throw Error('canonical mismatch');
 const stateStart=await rpc(url,'eth_getBlockByNumber',[stateBlock,false]);const code=await rpc(url,'eth_getCode',[address,stateBlock]),rawCode=code.slice(2),expected=compiled.evm.deployedBytecode.object;
 if(rawCode.length!==expected.length)throw Error('runtime length mismatch');
 const skip=new Set;for(const ranges of Object.values(compiled.evm.deployedBytecode.immutableReferences??{}))for(const x of ranges)for(let i=x.start*2;i<(x.start+x.length)*2;i++)skip.add(i);
 for(let i=0;i<rawCode.length;i++)if(!skip.has(i)&&rawCode[i]!==expected[i])throw Error('runtime bytecode mismatch');
 const read=async(name,args=[])=>decodeFunctionResult({abi,functionName:name,data:await rpc(url,'eth_call',[{to:address,data:encodeFunctionData({abi,functionName:name,args})},stateBlock])});
 const own=[];for(const name of ['source','token','registry','reviewer','tokenCodeHash','registryCodeHash','maxOrderCap','maxDayCap','maxBudgetCap','perOrderCap','perDayCap','remainingBudget','paused','cumulativePaid'])own.push(await read(name));
 const wanted=[p.route.source,p.route.token,p.route.registry,p.route.reviewer,p.tokenCodeHash,p.registryCodeHash,100n*10n**18n,500n*10n**18n,1000n*10n**18n,0n,0n,0n,true,0n];
 for(let i=0;i<wanted.length;i++)if(typeof wanted[i]==='string'?lower(own[i])!==wanted[i]:own[i]!==wanted[i])throw Error('immutable/state mismatch '+i);
 const tokABI=parseAbi(['function allowance(address,address) view returns(uint256)','function balanceOf(address) view returns(uint256)']);
 const ar=async(name,args)=>decodeFunctionResult({abi:tokABI,functionName:name,data:await rpc(url,'eth_call',[{to:p.route.token,data:encodeFunctionData({abi:tokABI,functionName:name,args})},stateBlock])});
 const allowance=await ar('allowance',[p.route.source,address]),contractBalance=await ar('balanceOf',[address]);
 if(allowance!==0n||contractBalance!==0n)throw Error('unexpected funds or approval');
 const after=await rpc(url,'eth_getBlockByNumber',[r.blockNumber,false]);const stateAfter=await rpc(url,'eth_getBlockByNumber',[stateBlock,false]);if(after.hash!==block.hash||stateAfter.hash!==stateStart.hash)throw Error('canonical block changed');
 const fee=BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice);if(fee>200000000000000n)throw Error('Gas cap exceeded');
 return {hash,address,stateBlock:BigInt(stateBlock).toString(),stateHash:stateStart.hash,blockHash:block.hash,blockNumber:BigInt(block.number).toString(),runtimeCodeHash:keccak256(code),feeRaw:fee.toString(),paused:true,remainingBudget:'0',allowance:'0',balance:'0',source:p.route.source,token:p.route.token,registry:p.route.registry,reviewer:p.route.reviewer};
}));if(JSON.stringify(observations[0])!==JSON.stringify(observations[1]))throw Error('independent mismatch');fs.writeFileSync('allowance-deployed-verified.json',JSON.stringify(observations[0],null,2));console.log('VERIFIED',JSON.stringify(observations[0]));
