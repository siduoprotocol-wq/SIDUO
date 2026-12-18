(() => {
  "use strict";
  const lab=new URL(location.href);
  // This UI belongs to an intercepted, synthetic browser fixture only, not to the real shop.
  if(lab.origin!=="https://fulfillment.siduoprotocol.test")return;
  const el=id=>document.getElementById(id);
  const roleName={seller:"商家 · 发货",buyer:"买家 · 收货与售后",mediator:"管理员 · 售后处理"};
  const shippingNames={ready:"待发货",shipped:"已发货",received:"已收货"};
  const cases={open:"售后处理中",accepted:"已同意售后，未退款",rejected:"售后已拒绝"};
  const reasons={delivery_issue:"物流异常",damaged:"商品损坏",wrong_item:"发错商品"};
  const messages={ship:"模拟发货已登记。",receive:"模拟订单已确认收货。",open_case:"售后申请已提交。",accept_case:"已记录同意售后，没有退款。",reject_case:"已记录拒绝售后。"};
  let busy=false;
  function button(label,fn){
    const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b;
  }
  function info(host,text){
    const note=document.createElement("p");note.textContent=text;host.append(note);
  }
  function labeledForm(host,label,control,buttonLabel,action){
    const form=document.createElement("form"),text=document.createElement("label"),submit=document.createElement("button");
    control.id="action-input";text.htmlFor=control.id;text.textContent=label;
    submit.type="submit";submit.textContent=buttonLabel;
    form.append(text,control,submit);
    form.onsubmit=e=>{e.preventDefault();request(action,control.value.trim());};
    host.append(form);
  }
  function show({role,order}){
    if(!Object.hasOwn(roleName,role)||!order||!Object.hasOwn(shippingNames,order.shipping)||order.aftercare!==null&&!Object.hasOwn(cases,order.aftercare)||
       order.label!==null&&(typeof order.label!=="string"||!/^SIM-[0-9A-Z]{4,24}$/.test(order.label)))throw Error();
    el("role-heading").textContent=roleName[role];
    el("shipping").textContent=shippingNames[order.shipping];el("label").textContent=order.label??"未登记";
    el("aftercare").textContent=order.aftercare===null?"无售后申请":cases[order.aftercare];
    const host=el("controls");host.replaceChildren();
    if(role==="seller"){
      if(order.shipping==="ready"){
        const input=document.createElement("input");input.required=true;input.maxLength=28;input.pattern="SIM-[0-9A-Z]{4,24}";input.placeholder="例如 SIM-0001";
        labeledForm(host,"模拟物流编号",input,"登记模拟发货","ship");
      }else info(host,"发货已登记，等待买家收货或提交售后。");
    }else if(role==="buyer"){
      if(order.shipping==="ready")info(host,"商家还没登记发货。");
      if(order.aftercare==="open"||order.aftercare==="accepted")info(host,"售后未处理完，暂不能确认收货。");
      if(order.shipping==="shipped"&&(order.aftercare===null||order.aftercare==="rejected")) host.append(button("确认收货",()=>request("receive")));
      if(order.shipping!=="ready"&&order.aftercare===null){
        const select=document.createElement("select");
        for(const [k,name] of Object.entries(reasons)){const option=document.createElement("option");option.value=k;option.textContent=name;select.append(option);}
        labeledForm(host,"售后原因",select,"申请售后","open_case");
      }
    }else if(order.aftercare==="open"){
      info(host,"售后原因："+(reasons[order.aftercare_reason]??"未记录")+"。审批只记录处理决定，不发起退款。");
      const row=document.createElement("div");row.className="actions";
      row.append(button("同意售后",()=>request("accept_case")),button("拒绝售后",()=>request("reject_case")));
      host.append(row);
    }else info(host,order.aftercare===null?"当前没有待处理售后。":"该售后申请已处理。");
  }
  async function request(action=null,arg=null){
    if(busy)return;
    busy=true;el("refresh").disabled=true;
    const oldControls=[...el("controls").querySelectorAll("button,input,select")];
    oldControls.forEach(x=>x.disabled=true);
    el("status").textContent=action?"正在提交…":"正在读取…";
    try{
      const response=await fetch("./fixture",action?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,arg}),cache:"no-store",redirect:"error"}:{cache:"no-store",redirect:"error"});
      if(!response.ok)throw Object.assign(Error(),{status:response.status});
      show(await response.json());
      el("status").textContent=action?messages[action]:"";
    }catch(e){
      if(e.status===403){el("controls").replaceChildren();el("shipping").textContent="无权查看";el("label").textContent="—";el("aftercare").textContent="—";}
      el("status").textContent=e.status===403?"当前身份无权查看或操作此订单。":"未确认操作结果，请刷新状态。";
    }finally{
      busy=false;el("refresh").disabled=false;oldControls.forEach(x=>x.disabled=false);
    }
  }
  el("refresh").onclick=()=>request();
  request();
})();
