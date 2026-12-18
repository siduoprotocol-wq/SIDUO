import hashlib,sys
from copy import copy
from pathlib import Path
from zipfile import ZipFile

OLD="portal/member/member-overview-20261218.js"
NEW="portal/member/member-auto-balance-20261218.js"
HTML="portal/member/index.html"
BASE="a1ff3ff2e0fcc17133bcbebc985821665edc63d93b43924ed602c5b8d61a6630"

def replace(s,a,b):
    if s.count(a)!=1: raise ValueError(f"Unexpected source near {a[:80]!r}")
    return s.replace(a,b,1)

def html(s,old=OLD,new=NEW):
    s=replace(s,'<p id="workspace-member-next"></p>','<p id="workspace-member-next"></p>\n  <p>SO 链上余额：<strong id="workspace-so-balance" role="status">登录后自动查询。</strong></p>')
    s=replace(s,'<span>查 SO 余额</span>','<span>查看 SO 余额</span>')
    s=replace(s,'id="own-balance" class="wallet-state" role="status">尚未查询。</p>','id="own-balance" class="wallet-state" role="status">登录后自动查询。</p>')
    s=replace(s,'id="read-own-balance" type="button">查询 SO 余额','id="read-own-balance" type="button" hidden>重试查询')
    return replace(s,"./"+Path(old).name,"./"+Path(new).name)

def js(s):
    s=replace(s,'  function clearOwnRead(){','''  let balanceRead=null, balanceState="idle";
  function showBalance(message){
    el("own-balance").textContent=message;
    el("workspace-so-balance").textContent=message;
  }
  function resetBalance(){
    balanceRead?.abort();
    balanceRead=null;balanceState="idle";
    showBalance("登录后自动查询。");
    el("own-chain-link").removeAttribute("href");
    el("own-chain-link").hidden=true;
  }
  function clearOwnRead(){''')
    s=replace(s,'''    el("own-balance").textContent="尚未查询。";
    el("own-chain-link").removeAttribute("href");
    el("own-chain-link").hidden=true;''','    resetBalance();')
    a=s.index('  assetButton.onclick=()=>readOwn("member_assets"')
    b=s.index('  historyButton.onclick',a)
    s=s[:a]+'''  function displayBalance(result, wallet){
    const d=result?.balanceRaw,t=Date.parse(result?.checkedAt);
    if(result?.wallet!==wallet||typeof d!=="string"||!/^(0|[1-9][0-9]{0,77})$/.test(d)||
      !Number.isFinite(t)||typeof result.checkedAt!=="string")throw Error("invalid_balance");
    const base=10n**18n,raw=BigInt(d),f=(raw%base).toString().padStart(18,"0").replace(/0+$/,"");
    if(raw>2n**256n-1n)throw Error("invalid_balance");
    showBalance((raw/base).toLocaleString("zh-CN")+(f?"."+f:"")+" SO · "+new Date(t).toLocaleString("zh-CN"));
    const link=el("own-chain-link");
    link.href="https://bscscan.com/token/0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f?a="+encodeURIComponent(wallet);
    link.hidden=false;
  }
  async function readBalance(retry=false){
    if(!session||balanceRead||(retry?balanceState!=="error":balanceState!=="idle"))return;
    const id=version,secret=session,wallet=address,controller=new AbortController();
    const current=()=>id===version&&secret===session&&wallet===address&&balanceRead===controller;
    balanceRead=controller;balanceState="loading";
    showBalance("正在查询链上余额…");render();
    try{
      await check(id);
      if(!current())return;
      if(Date.now()>=deadline)return expired();
      const result=await post("wallet-member",{action:"member_assets",session:secret},
        AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]));
      if(!current())return;
      await check(id);
      if(!current())return;
      if(Date.now()>=deadline)return expired();
      displayBalance(result,wallet);
      balanceState="ready";
    }catch(error){
      if(!current())return;
      if(error.message==="wallet")return changed();
      if(error.status===401)return expired();
      balanceState="error";
      showBalance("暂时无法查询链上余额。");
    }finally{
      if(current()){balanceRead=null;render();}
    }
  }
  assetButton.onclick=()=>readBalance(true);
'''+s[b:]
    s=replace(s,'    assetButton.disabled=busy||!session;',
      '    assetButton.hidden=!session||balanceState!=="error";\n    assetButton.disabled=!session||balanceState!=="error"||Boolean(balanceRead);')
    s=replace(s,'  async function post(route, body) {','  async function post(route, body, signal=AbortSignal.timeout(20000)) {')
    s=replace(s,'cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),','cache: "no-store", redirect: "error", signal,')
    s=replace(s,'        timer = setTimeout(expired,deadline-Date.now());','        timer = setTimeout(expired,deadline-Date.now());\n        void readBalance();')
    return s

def build(src,out):
    if out.exists() or hashlib.sha256(src.read_bytes()).hexdigest()!=BASE: raise ValueError("Unexpected baseline or existing output")
    with ZipFile(src) as a, ZipFile(out,"x") as b:
        for i in a.infolist():
            b.writestr(copy(i),html(a.read(i).decode()).encode() if i.filename==HTML else a.read(i))
        b.writestr(NEW,js(a.read(OLD).decode()).encode())

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
