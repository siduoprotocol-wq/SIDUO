"use strict";
const e=id=>document.getElementById(id), profile=e("profile"), status=e("status");
let busy=false, seq=0;
const requests=new Map();
const states={placed:"已提交",preparing:"处理中",fulfilled:"已完成",cancelled:"已取消"};
const msg={ITEM_UNAVAILABLE:"库存不足，未生成订单。",INVALID_STOCK_BALANCE:"库存不能小于零。",INVALID_ORDER_TRANSITION:"订单状态已变化，请刷新。"};
const node=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
const button=(text,fn,blocked=false)=>{const b=node("button",text);b.disabled=blocked||busy;b.onclick=fn;return b;};
function note(text){status.textContent=text;}
async function api(view,path,body){
 const r=await fetch("/api/"+path,{method:body?"POST":"GET",cache:"no-store",headers:{"x-demo-profile":view,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Object.assign(Error(data.error),{definite:r.status<500});
 return data;
}
async function refresh(){
 const version=++seq, view=profile.value, admin=view==="admin";
 e("catalog-title").textContent=admin?"库存管理":"测试商品";
 e("orders-title").textContent=admin?"后台订单":"我的订单";
 e("catalog").replaceChildren();e("orders").replaceChildren();
 try{
  const [items,orders]=await Promise.all([api(view,admin?"inventory":"catalog"),api(view,"orders")]);
  if(version!==seq)return;
  for(const item of items){
   const card=node("article");card.className="card";
   card.append(node("h3",item.title),node("p",admin?"可用库存："+item.available:item.in_stock?"有库存":"暂无库存"));
   const actions=node("div");actions.className="row";
   if(admin){
    for(const delta of [1,-1])actions.append(button(delta>0?"补货 +1":"减少 −1",
     ()=>write("adjust",{sku:item.sku,delta},item.sku+"|"+delta,"库存已更新。"),delta<0 && item.available===0));
   }else{
    const buy=button("提交 1 件测试订单",()=>write("place",{sku:item.sku,quantity:1},item.sku,"测试订单已提交，未收款。"),!item.in_stock);
    buy.className="primary";actions.append(buy);
   }
   card.append(actions);e("catalog").append(card);
  }
  for(const order of orders){
   const card=node("article");card.className="card";
   card.append(node("h3",states[order.status]??order.status),node("p",order.sku+" × "+order.quantity),node("p","编号："+order.id.slice(0,8)));
   if(admin && ["placed","preparing"].includes(order.status)){
    const actions=node("div");actions.className="row";
    const next=order.status==="placed"?"preparing":"fulfilled";
    actions.append(button(next==="preparing"?"开始处理":"完成订单",()=>write("advance",{id:order.id,next},null,"订单状态已更新。")),
      button("取消并返还库存",()=>write("advance",{id:order.id,next:"cancelled"},null,"订单已取消，库存已返还。")));
    card.append(actions);
   }
   e("orders").append(card);
  }
  if(!orders.length)e("orders").append(node("p","暂无测试订单。"));
 }catch(error){if(version===seq)note("暂时无法读取测试数据。");}
}
async function write(action,body,key,done){
 if(busy)return;
 const view=profile.value;
 busy=true;profile.disabled=true;
 document.querySelectorAll("button").forEach(b=>b.disabled=true);
 note("处理中…");
 const pending=key===null?null:view+"|"+action+"|"+key;
 if(pending){if(!requests.has(pending))requests.set(pending,crypto.randomUUID());body.request=requests.get(pending);}
 try{await api(view,action,body);if(pending)requests.delete(pending);note(done);}
 catch(error){if(pending&&error.definite)requests.delete(pending);note(msg[error.message]??"结果待确认；重试同一操作不会重复扣库存。");}
 finally{busy=false;profile.disabled=false;await refresh();}
}
profile.onchange=()=>{note("");refresh();};
refresh();