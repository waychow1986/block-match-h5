import * as L from './lib.mjs';
const b=await L.browser(); const out={};
for(const mobile of [false,true]){ const tag=mobile?'390':'1440';
  const ctx=await L.newCtx(b,mobile); const p=await ctx.newPage(); const errs=[];
  p.on('console',m=>{ if(['error','warning'].includes(m.type())) errs.push(m.type()+': '+m.text()); }); p.on('pageerror',e=>errs.push('pageerror: '+e.message));
  await L.setTime(p,'2026-12-04T10:00'); await p.goto(L.URL);
  await L.seed(p,{v:1,days:{'2026-12-03':{best:2600,done:true},'2026-12-04':{best:2800,done:true}},streak:{last:'2026-12-04',current:12,longest:12}});
  await L.openDaily(p);
  const m=await p.evaluate(()=>{ const c=document.querySelector('.mode-pane:not([hidden]) .daily-card'); const r=c.getBoundingClientRect();
    const outs=[...c.querySelectorAll('output')].map(o=>{const q=o.getBoundingClientRect(); return {name:o.getAttribute('aria-label'),text:o.textContent,left:q.left,right:q.right,visible:o.checkVisibility()};});
    return {innerWidth, scrollWidth:document.documentElement.scrollWidth, card:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}, outputs:outs, cardText:c.innerText}; });
  out[tag]={metrics:m, consoleErrors:errs};
  await p.screenshot({path:`${L.EV}/lf001-${tag}-statuscard.png`});
  await ctx.close(); }
L.save('lf001-layout-data.json',out); console.log(JSON.stringify(out,null,1)); await b.close();
