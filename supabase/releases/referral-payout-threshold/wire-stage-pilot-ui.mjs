import {readFileSync,writeFileSync} from "node:fs";
const read=f=>readFileSync(f,"utf8"),write=(f,s)=>writeFileSync(f,s);
function replace(src,a,b){if(src.split(a).length!==2)throw Error("Unexpected baseline: "+a);return src.replace(a,()=>b);}
const render=`function rewardSnapshotTo(host,result){
    const labels={threshold_unset:"未设置发放门槛",accumulating:"累计中",ready:"已达门槛",in_flight:"发放处理中"};
    const rowLabels={paid:"已发放",awaiting_receipt:"待链上核验",reserved:"待钱包确认"};
    const amt=v=>{if(typeof v!=="string"||!/^\\d{1,81}$/.test(v))throw Error("amount");return v;};
    if(!result||!Object.hasOwn(labels,result.state)||!Array.isArray(result.entries)||result.entries.length>50)throw Error("snapshot");
    const add=(parent,s)=>{const p=document.createElement("p");p.textContent=s;parent.append(p);return p;};
    const block=document.createDocumentFragment();
    add(block,"测试网 · "+labels[result.state]+"（金额为测试代币最小单位）");
    add(block,"累计待发："+amt(result.pendingRaw)+"；处理中："+amt(result.reservedRaw)+"；已发放："+amt(result.paidRaw));
    if(result.thresholdRaw!==null)add(block,"发放门槛："+amt(result.thresholdRaw)+"；还差："+amt(result.remainingRaw));
    for(const entry of result.entries){
      if(entry.chain!==97||!Object.hasOwn(rowLabels,entry.status))throw Error("batch");
      const row=add(block,rowLabels[entry.status]+" · "+amt(entry.amountRaw));
      if(entry.status==="paid"){
        if(typeof entry.txHash!=="string"||!/^0x[0-9a-f]{64}$/.test(entry.txHash))throw Error("receipt");
        const a=document.createElement("a");
        a.href="https://testnet.bscscan.com/tx/"+entry.txHash;a.target="_blank";a.rel="noopener noreferrer";
        a.textContent="查看测试网交易 "+entry.txHash;row.append(" · ",a);
      }
    }
    host.replaceChildren(block);
  }`;
let mh=read("member.html"),ah=read("admin.html"),mj=read("member.js"),aj=read("admin.js");
mh=replace(mh,'<div id="own-reward-history" aria-live="polite"></div>','<div id="own-reward-history" aria-live="polite"></div><button id="reward-snapshot-test" type="button">查看测试发放进度</button><div id="reward-snapshot-output" aria-live="polite"></div>');
mh=replace(mh,'./member-shop-fallback-20261219.js','./member-reward-pilot-20261219.js');
ah=replace(ah,'./admin-stage-reward-ledger-20261219.js','./admin-reward-pilot-20261219.js');
mj=replace(mj,'  rewardsButton.onclick=',`  ${render}
  const testRewardHost=el("reward-snapshot-output");
  el("reward-snapshot-test").onclick=()=>readOwn("member_reward_snapshot",result=>rewardSnapshotTo(testRewardHost,result),testRewardHost);
  rewardsButton.onclick=`);
mj=replace(mj,'    el("own-reward-history").replaceChildren();','    el("own-reward-history").replaceChildren();\n    el("reward-snapshot-output").replaceChildren();');
aj=replace(aj,'  function showMembers(',`  ${render}
  function showMembers(`);
aj=replace(aj,'      details.append(label,list,readBalance);',`      details.append(label,list,readBalance);
      const rewardButton=document.createElement("button"),rewardHost=document.createElement("div");
      rewardButton.type="button";rewardButton.textContent="查看测试发放进度";rewardHost.setAttribute("aria-live","polite");
      rewardButton.onclick=async()=>{
        if(busy)return;
        rewardButton.disabled=true;
        rewardHost.textContent="查询中…";
        try{await run("admin_reward_snapshot",{wallet_address:row.wallet_address},rewardHost);}
        finally{rewardButton.disabled=false;}
      };
      details.append(rewardButton,rewardHost);`);
aj=replace(aj,'&& action !== "member_so_balance" && action !== "member_directory"','&& action !== "member_so_balance" && action !== "admin_reward_snapshot" && action !== "member_directory"');
aj=replace(aj,'      else if(action==="reward_ledger_read") showRewardLedger(result);',`      else if(action==="admin_reward_snapshot"){
        if(article?.isConnected)rewardSnapshotTo(article,result);
        return true;
      }
      else if(action==="reward_ledger_read") showRewardLedger(result);`);
write("member-preview.html",mh);write("admin-preview.html",ah);
write("member-reward-pilot-20261219.js",mj);write("admin-reward-pilot-20261219.js",aj);
