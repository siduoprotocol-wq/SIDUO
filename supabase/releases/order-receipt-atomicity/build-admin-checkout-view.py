"""Offline build against the reviewed staging Admin assets, not a deploy command."""
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile

old="admin-stage-reward-ledger-20261219.js"
new="admin-stage-checkout-review-20261219.js"
def patch(source,needle,replacement):
    if source.count(needle)!=1: raise ValueError("Unexpected admin baseline")
    return source.replace(needle,replacement,1)
def build(source,out):
    with ZipFile(source) as z:
        h=z.read("portal/admin/index.html")
        j=z.read("portal/admin/"+old)
    for data,expected in [(h,"d7ca34cceb3f46b1e517d50a69cc8b7baf9b2933fa80a96d17d0b5dd451ec99c"),(j,"08b8f9ce8dd7d27687b55d3043942d2eb809ac3dbcd4740fd837a81f790ba130")]:
        if hashlib.sha256(data).hexdigest()!=expected: raise ValueError("Review the current admin baseline before building")
    h=h.decode()
    h=patch(h,old,new)
    h=patch(h,'</nav>\n<h2 id="console-heading"', '<section class="work-group" id="checkout-review-nav" hidden><h3>商城管理</h3><button type="button" id="checkout-review-open" data-module="checkout-review" aria-pressed="false">待复核款项</button></section></nav>\n<h2 id="console-heading"')
    h=patch(h,'<section data-areas="announcements"','<section data-areas="checkout-review" aria-label="商城待复核款项" hidden><p id="checkout-review-note" role="status" aria-live="polite"></p><button type="button" id="checkout-review-refresh">重新加载</button><button type="button" id="checkout-review-more" hidden>加载更多</button><div id="checkout-review-list"></div></section>\n<section data-areas="announcements"')
    j=j.decode()
    j=patch(j,'    stats:["数据统计"', '    "checkout-review":["待复核款项","只读核对超时到账和额外付款，不处理退款或结算。"],\n    stats:["数据统计"')
    j=patch(j,'    if(!Object.hasOwn(moduleInfo,module))return;', '    if(!Object.hasOwn(moduleInfo,module)||(module==="checkout-review"&&!checkoutAllowed))return;')
    j=patch(j,'  function clearConsole(){clearRewardLedger();','  function clearConsole(){clearCheckoutReview();clearRewardLedger();')
    j=patch(j,'  let rewardNext=null;', '''  let checkoutAllowed=false, checkoutNext=null;
  function clearCheckoutReview(){
    checkoutAllowed=false;checkoutNext=null;
    el("checkout-review-nav").hidden=true;
    el("checkout-review-list").replaceChildren();
    el("checkout-review-note").textContent="";
    el("checkout-review-more").hidden=true;
  }
  const checkoutReasons={hold_unavailable:"订单已关闭",received_after_deadline:"超过付款期限",confirmation_after_deadline:"确认时订单已超时",additional_payment:"已付款订单收到额外款项"};
  function renderCheckoutReview(data,append){
    if(!checkoutAllowed||!Array.isArray(data?.rows)||data.rows.length>20)throw Error();
    const nodes=data.rows.map(r=>{
      if(!Object.hasOwn(checkoutReasons,r?.reason)||!["USDT","USDC"].includes(r.asset)||
          typeof r.amount_minor!=="string"||!/^\\d{1,78}$/.test(r.amount_minor)||
          typeof r.order_id!=="string"||!/^0x[a-f0-9]{64}$/.test(r.receipt_key?.txHash??""))throw Error();
      const item=document.createElement("article"), details=document.createElement("details");
      const title=document.createElement("strong"), summary=document.createElement("summary");
      title.textContent=r.asset+" · "+checkoutReasons[r.reason];
      summary.textContent="查看订单与交易详情";
      const fields=[
        "订单："+r.order_id, "金额："+r.amount_minor+"（链上最小单位）",
        "交易哈希："+r.receipt_key.txHash, "链上时间："+r.observed_at, "记录时间："+r.recorded_at
      ];
      details.append(summary);
      for(const value of fields){const line=document.createElement("p");line.style.overflowWrap="anywhere";line.textContent=value;details.append(line);}
      item.append(title,details);return item;
    });
    const list=el("checkout-review-list");
    if(append)list.append(...nodes);else list.replaceChildren(...nodes);
    checkoutNext=data.next??null;
    el("checkout-review-more").hidden=!checkoutNext;
    el("checkout-review-note").textContent=list.children.length?"已显示 "+list.children.length+" 条待复核款项。":"暂无待复核款项。";
  }
  const queryCheckout=()=>checkoutAllowed&&run("checkout_review_read",{checkout_review_page:{limit:20}});
  el("checkout-review-open").onclick=()=>{if(checkoutAllowed){showModule("checkout-review");return queryCheckout();}};
  el("checkout-review-refresh").onclick=queryCheckout;
  el("checkout-review-more").onclick=()=>checkoutAllowed&&checkoutNext&&run("checkout_review_read",{checkout_review_page:{limit:20,before:checkoutNext}});
  let rewardNext=null;''')
    j=patch(j,'  async function run(action, row, article, signingIn=false) {\n    if (busy) return;', '  async function run(action, row, article, signingIn=false) {\n    if (busy||(action==="checkout_review_read"&&!checkoutAllowed)) return;')
    j=patch(j,'"reward_receipt_verify","reward_ledger_read","admin_permissions"','"reward_receipt_verify","reward_ledger_read","checkout_review_read","admin_permissions"')
    j=patch(j,'...(action==="reward_ledger_read"?{reward_page:row?.reward_page??{limit:20}}:{})','...(action==="reward_ledger_read"?{reward_page:row?.reward_page??{limit:20}}:{}),...(action==="checkout_review_read"?{checkout_review_page:row.checkout_review_page}:{})')
    j=patch(j,'      if(signingIn){\n        showModule("users");','      if(signingIn){\n        checkoutAllowed=result.role==="super_admin"; el("checkout-review-nav").hidden=!checkoutAllowed;\n        showModule("users");')
    j=patch(j,'      else if(action==="reward_ledger_read")','      else if(action==="checkout_review_read") renderCheckoutReview(result,Boolean(row.checkout_review_page.before));\n      else if(action==="reward_ledger_read")')
    j=patch(j,'      if(action==="reward_ledger_read"&&e.status','      if(action==="checkout_review_read"&&e.status===403){clearCheckoutReview();showModule("users");say("仅有效的超级管理员可查看待复核款项。");return;}\n      if(action==="checkout_review_read"&&e.status!==401&&e.message!=="wallet"){el("checkout-review-note").textContent="暂时无法查询，请重试。";return;}\n      if(action==="reward_ledger_read"&&e.status')
    out.mkdir(parents=True,exist_ok=True)
    (out/"index.html").write_text(h)
    (out/new).write_text(j)
if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
