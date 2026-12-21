(() => {
  "use strict";
  const priceText = /^(0|[1-9][0-9]{0,11})([.][0-9]{1,12})?$/;
  const validPrice = value => typeof value === "string" && priceText.test(value) && /[1-9]/.test(value);
  const clock = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const stamp = date => clock.format(new Date(date));
  const precise = value => {
    const [whole,fraction=""]=value.split(".");
    return BigInt(whole+fraction.padEnd(12,"0"));
  };
  const make = (name,value) => {const e=document.createElement(name); if(value!==undefined)e.textContent=value;return e;};
  const svg = (name,attrs={}) => {const e=document.createElementNS("http://www.w3.org/2000/svg",name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  function snapshot(raw,admin){
    if(!raw || raw.unit!=="USDT" || raw.source!=="platform_algorithm" || typeof raw.truncated!=="boolean" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(raw.day??"") || (admin && !/^(0|[1-9][0-9]{0,18})$/.test(raw.version??"")) ||
      !Array.isArray(raw.points) || raw.points.length>1440)throw Error("snapshot");
    const begin=Date.parse(raw.startsAt), end=Date.parse(raw.endsAt), asOf=Date.parse(raw.asOf);
    if(!Number.isFinite(begin) || end-begin!==86400000 || !Number.isFinite(asOf) || asOf<begin || asOf>=end ||
      begin!==Date.parse(raw.day+"T00:00:00+08:00"))throw Error("date");
    let previous=begin;
    const points=raw.points.map(row=>{
      const at=Date.parse(row?.at);
      if(!validPrice(row?.price) || !Number.isFinite(at) || at<previous || at>asOf || at>=end)throw Error("point");
      previous=at;
      return {at,price:row.price};
    });
    return {day:raw.day,begin,end,asOf,points,truncated:raw.truncated,version:raw.version,settings:raw.settings};
  }
  const hourMs=3600000;
  function hourly(data){
    const result=[];
    const partialHour=data.truncated?Math.floor((data.points[0].at-data.begin)/hourMs):-1;
    for(const point of data.points){
      const hour=Math.floor((point.at-data.begin)/hourMs);
      if(hour===partialHour)continue;
      const last=result.at(-1);
      const value=precise(point.price);
      if(last?.hour!==hour){
        result.push({hour,open:point.price,high:point.price,low:point.price,close:point.price});
      }else{
        if(value>precise(last.high))last.high=point.price;
        if(value<precise(last.low))last.low=point.price;
        last.close=point.price;
      }
    }
    return result;
  }
  function candles(data,parent){
    const bars=hourly(data);
    parent.append(make("p","1 小时 K 线 · 北京时间 · 按已启用的算法规则绘制"));
    if(!bars.length){parent.append(make("p","暂无可绘制的时段。"));return;}
    const plot=svg("svg",{class:"so-day-chart",viewBox:"0 0 600 165",role:"img","aria-label":"今日 SO 平台算法参考价 1 小时 K 线（北京时间）"});
    plot.append(svg("rect",{x:32,y:12,width:536,height:116,rx:8,fill:"#12223b"}));
    const low=bars.map(b=>precise(b.low)).reduce((a,b)=>a<b?a:b),high=bars.map(b=>precise(b.high)).reduce((a,b)=>a>b?a:b);
    const y=v=>high===low?70:116-92*Number(precise(v)-low)/Number(high-low);
    for(let i=0;i<=4;i++){
      const x=32+i*134,label=svg("text",{x,y:153,fill:"#bbcee7","text-anchor":"middle","font-size":14});
      plot.append(svg("line",{x1:x,y1:12,x2:x,y2:128,stroke:"#37516f","stroke-width":1}));
      label.textContent=["00:00","06:00","12:00","18:00","24:00"][i];plot.append(label);
    }
    for(const bar of bars){
      const x=32+536*(bar.hour+.5)/24;
      const opening=y(bar.open),closing=y(bar.close);
      const color=closing<opening?"#64dfb3":closing>opening?"#ff868c":"#ffcf62";
      const group=svg("g");
      const tip=svg("title");
      tip.textContent=String(bar.hour).padStart(2,"0")+":00 · 开 "+bar.open+" · 高 "+bar.high+" · 低 "+bar.low+" · 收 "+bar.close+" USDT/SO";
      group.append(tip,svg("line",{x1:x,y1:y(bar.high),x2:x,y2:y(bar.low),stroke:color,"stroke-width":2}),
        svg("rect",{x:x-5,y:Math.min(opening,closing),width:10,height:Math.max(2,Math.abs(opening-closing)),fill:color,rx:1}));
      plot.append(group);
    }
    parent.append(plot);
  }
  function chart(data,parent){
    if(!data.points.length)return;
    const points=data.points;
    const plot=svg("svg",{class:"so-day-chart",viewBox:"0 0 600 165",role:"img","aria-label":"今日 SO 平台算法参考价走势（北京时间）"});
    plot.append(svg("rect",{x:32,y:12,width:536,height:116,rx:8,fill:"#12223b"}));
    const values=points.map(p=>precise(p.price));
    const low=values.reduce((a,b)=>a<b?a:b), high=values.reduce((a,b)=>a>b?a:b);
    const graph=(p,i)=>[32+536*(p.at-data.begin)/(data.end-data.begin),high===low?70:116-92*Number(values[i]-low)/Number(high-low)];
    for(let i=0;i<=4;i++){
      const x=32+i*134,label=svg("text",{x,y:153,fill:"#bbcee7","text-anchor":"middle","font-size":14});
      plot.append(svg("line",{x1:x,y1:12,x2:x,y2:128,stroke:"#37516f","stroke-width":1}));
      label.textContent=["00:00","06:00","12:00","18:00","24:00"][i];plot.append(label);
    }
    if(points.length>1){
      const line=points.map((p,i)=>{
        const [x,y]=graph(p,i);
        return i===0?"M"+x+" "+y:"H"+x+"V"+y;
      }).join("");
      plot.append(svg("path",{d:line,fill:"none",stroke:"#ffcf62","stroke-width":3,"stroke-linejoin":"round"}));
    }
    const [x,y]=graph(points[points.length-1],points.length-1);
    const marker=svg("circle",{cx:x,cy:y,r:4,fill:"#ffcf62"});
    const tooltip=svg("title");tooltip.textContent=stamp(points.at(-1).at)+" · "+points.at(-1).price+" USDT/SO";
    marker.append(tooltip);plot.append(marker);
    parent.append(plot);

  }
  function mount(root,{admin=false,read,publish}){
    if(!root)return {load(){},clear(){}};
    const status=make("p"), content=make("div"), refresh=make("button","刷新今日价格");
    status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    refresh.type="button";refresh.className=admin?"":"provider-choice";
    const form=admin?make("form"):null;
    const controls=admin?make("div"):null;
    const input=admin?make("input"):null;
    const save=admin?make("button","启用算法设置"):null;
    const maximum=admin?make("input"):null, cycle=admin?make("input"):null;
    let revision=0,current=null,busy=false,rollover,mode="line",dirty=false;
    const price=make("strong"),chartSwitch=make("div");
    chartSwitch.className="so-chart-picker";
    chartSwitch.setAttribute("role","group");chartSwitch.setAttribute("aria-label","参考价图表类型");
    const lineButton=make("button","分时"), kButton=make("button","K 线");
    for(const button of [lineButton,kButton]){button.type="button";button.className=admin?"":"provider-choice";chartSwitch.append(button);}
    function draw(){
      lineButton.setAttribute("aria-pressed",String(mode==="line"));
      kButton.setAttribute("aria-pressed",String(mode==="candle"));
      content.replaceChildren();
      if(!current?.points.length)return;
      if(mode==="candle")candles(current,content);
      else chart(current,content);
    }
    lineButton.onclick=()=>{mode="line";draw();};
    kButton.onclick=()=>{mode="candle";draw();};
    root.append(make("h2","今日 SO 平台算法参考价"),make("p","按管理员设定的区间和周期计算，不是市场成交价，不影响兑换报价。"),status,price,chartSwitch,content,refresh);
    price.hidden=true;chartSwitch.hidden=true;
    if(admin){
      const fields=[[input,"算法最低价（USDT/SO）","so-alg-min","decimal","1.000"],[maximum,"算法最高价（USDT/SO）","so-alg-max","decimal","1.005"],[cycle,"往返周期（分钟，偶数 4–1440）","so-alg-cycle","numeric","100"]];
      for(const [control,label,id,inputMode,def] of fields){
       const l=make("label",label+" ");control.id=id;control.inputMode=inputMode;control.autocomplete="off";control.required=true;
       control.value=def;control.oninput=()=>{dirty=true;};l.append(control);form.append(l);
      }
      save.type="submit";save.className="primary";form.append(save);
      form.hidden=true;controls.append(form);root.append(controls);
    }
    function clear(){
      clearTimeout(rollover);revision++;current=null;busy=false;status.textContent="";content.replaceChildren();refresh.disabled=false;
      price.textContent="";price.hidden=true;chartSwitch.hidden=true;
      if(form){form.hidden=true;dirty=false;save.disabled=false;}
    }
    function show(raw,message=""){
      const data=snapshot(raw,admin);
      current=data;content.replaceChildren();
      clearTimeout(rollover);
      const tick=()=>{if(root.closest("[hidden]")){rollover=setTimeout(tick,30000);return;}if(busy){rollover=setTimeout(tick,1000);return;}void load("",true);};
      rollover=setTimeout(tick,Math.max(1000,Math.min(30000,data.end-data.asOf)));
      const latest=data.points.at(-1);
      price.hidden=false;
      price.textContent=latest?"今日价格：1 SO = "+latest.price+" USDT":"今日价格：算法尚未启用";
      chartSwitch.hidden=!latest;
      draw();
      if(form){if(!dirty){input.value=data.settings?.min??"1.000";maximum.value=data.settings?.max??"1.005";cycle.value=String(data.settings?.cycleMinutes??100);}form.hidden=false;}
      status.textContent=message;
    }
    function wait(value){busy=value;refresh.disabled=value;if(save)save.disabled=value;}
    async function load(message="",silent=false){
      if(busy)return;const id=++revision;wait(true);
      if(!silent)status.textContent="正在读取算法参考价…";
      try{const out=await read();if(id===revision)show(out,message);}
      catch(error){if(id===revision){
        clearTimeout(rollover);current=null;content.replaceChildren();price.textContent="";price.hidden=true;chartSwitch.hidden=true;if(form)form.hidden=true;
        status.textContent=error?.status===403?"当前账户无权查看或管理参考价。":"暂时无法读取今日参考价，请刷新重试。";
      }}
      finally{if(id===revision)wait(false);}
    }
    refresh.onclick=()=>void load();
    if(form)form.onsubmit=async event=>{
      event.preventDefault();
      if(busy||!current)return;
      const min=input.value.trim(),max=maximum.value.trim(),c=cycle.value.trim();
      if(!/^(0|[1-9][0-9]{0,8})([.][0-9]{1,6})?$/.test(min)||! /^(0|[1-9][0-9]{0,8})([.][0-9]{1,6})?$/.test(max)||
        precise(min)<=0n||precise(max)<=precise(min)||!/^\d{1,4}$/.test(c)||Number(c)<4||Number(c)>1440||Number(c)%2!==0){
        status.textContent="请填写有效的区间和偶数周期（4–1440 分钟）。";return;
      }
      const settings={min,max,cycleMinutes:Number(c)};
      if(!confirm("启用 SO 算法区间 "+min+"–"+max+" USDT/SO，往返周期 "+c+" 分钟？不影响实际兑付。"))return;
      clearTimeout(rollover);const id=revision;wait(true);status.textContent="正在启用…";
      try{
        const out=await publish(settings,current.version);
        if(id!==revision)return;
        if(out?.stored!==true)throw Error("publish");
        dirty=false;wait(false);await load("算法设置已启用。");
      }catch(error){
        if(id!==revision)return;wait(false);
        if(error?.status===409)return void load("参考价已被更新，请核对后再发布。");
        if(error?.status===403){form.hidden=true;status.textContent="当前账户无权发布参考价。";}
        else {form.hidden=true;status.textContent="未能确认是否发布。请刷新核对，不要直接重复发布。";}
      }
    };
    return {load,clear};
  }
  window.SiduoDailyPrice=Object.freeze({mount});
})();
