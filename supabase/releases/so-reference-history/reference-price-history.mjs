// Display helpers for administrator-set prices, not quotes or market trades.
const decimal=/^(0|[1-9][0-9]{0,11})(?:\.([0-9]{1,12}))?$/;
function raw(price) {
  const m=typeof price==="string"&&decimal.exec(price);
  if(!m)throw Error("price");
  const n=BigInt(m[1])*10n**12n+BigInt((m[2]??"").padEnd(12,"0"));
  if(n===0n)throw Error("price");
  return n;
}
function point(p){
  if(!p||typeof p.at!=="string")throw Error("price record");
  const at=Date.parse(p.at);
  if(!Number.isFinite(at))throw Error("price time");
  return {at,raw:raw(p.price),price:p.price};
}
function percent(current,base) {
  const diff=current-base, n=diff<0n?-diff:diff;
  const units=(n*10000n+base/2n)/base;
  const prefix=units===0n?"":diff<0n?"-":"+";
  return prefix+String(units/100n)+"."+String(units%100n).padStart(2,"0")+"%";
}
export function priceView(feed) {
  if(feed?.source!=="platform_admin"||feed.quoteCurrency!=="USDT"||!Array.isArray(feed.points)||feed.points.length>200)
    throw Error("price feed");
  if(typeof feed.asOf!=="string"||!Number.isFinite(Date.parse(feed.asOf)))throw Error("clock");
  const asOf=Date.parse(feed.asOf);
  const current=feed.current===null?null:point(feed.current);
  const base=feed.baseline24h===null?null:point(feed.baseline24h);
  const points=feed.points.map(point);
  if((!current&&(base||points.length))||
     (current&&current.at>asOf)||(base&&base.at>asOf-86400000)||
     points.some((p,i)=>p.at>current?.at||(i>0&&p.at<points[i-1].at)))
    throw Error("price timeline");
  if(current&&points.length){
    const last=points.at(-1);
    if(last.at!==current.at||last.raw!==current.raw)throw Error("price mismatch");
  }
  let path=null;
  if(points.length>=2&&points[0].at<points.at(-1).at){
    const lo=points.reduce((a,p)=>a<p.raw?a:p.raw,points[0].raw);
    const hi=points.reduce((a,p)=>a>p.raw?a:p.raw,points[0].raw);
    const from=points[0].at, span=points.at(-1).at-from;
    const xy=(p)=>[(10+(p.at-from)*300/span).toFixed(2),hi===lo?"55":(100-Number((p.raw-lo)*9000n/(hi-lo))/100).toFixed(2)];
    path=points.map((p,i)=>{const [x,y]=xy(p);return i?"H"+x+"V"+y:"M"+x+" "+y;}).join(" ");
  }
  return {label:"平台参考价 · 非市场成交价",display:current===null?"暂无参考价":current.price+" USDT / SO",
    change24h:current&&base?percent(current.raw,base.raw):null,path,pointCount:points.length,lastUpdated:current?.at??null};
}

export function renderReferencePrice(host,feed,doc=host.ownerDocument) {
  const view=priceView(feed), h=doc.createElement("h3"),value=doc.createElement("p"),change=doc.createElement("p"),note=doc.createElement("p");
  h.textContent=view.label;
  value.textContent=view.display;
  change.textContent="24 小时涨跌："+(view.change24h??"暂无可比数据");
  note.textContent=view.path?"近 30 天内最近 "+view.pointCount+" 条改价记录。仅在管理员改价时更新。":"历史数据不足，暂不绘图。";
  if(!view.path){host.replaceChildren(h,value,change,note);return view;}
  const ns="http://www.w3.org/2000/svg",svg=doc.createElementNS(ns,"svg"),line=doc.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 320 110");svg.setAttribute("width","100%");svg.setAttribute("role","img");
  svg.setAttribute("aria-label","SO 平台参考价历史走势，"+view.pointCount+" 条记录");
  line.setAttribute("d",view.path);line.setAttribute("fill","none");line.setAttribute("stroke","currentColor");
  line.setAttribute("stroke-width","2");svg.append(line);
  const range=doc.createElement("p");
  range.textContent=feed.points[0].at.slice(0,10)+" 至 "+feed.points.at(-1).at.slice(0,10);
  host.replaceChildren(h,value,change,svg,range,note);
  return view;
}
