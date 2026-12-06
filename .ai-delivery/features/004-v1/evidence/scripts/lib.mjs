import { chromium } from 'playwright';
import fs from 'fs';
export const URL = process.env.AIDH_SERVICE_WEB_URL;
export const EV = '/workspace/agent/repo/.ai-delivery/features/004-v1/evidence';
fs.mkdirSync(EV, { recursive: true });
export const log = [];
export function note(s){ const l = `[${new Date().toISOString()}] ${s}`; console.log(l); log.push(l); }
export async function browser(){ return chromium.launch(); }
export async function newCtx(b, mobile=false){
  return b.newContext(mobile ? { viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:2, timezoneId:'Asia/Shanghai', locale:'zh-CN' }
    : { viewport:{width:1440,height:900}, timezoneId:'Asia/Shanghai', locale:'zh-CN' });
}
export const T = s => new Date(s + '+08:00');
export async function setTime(p, s){ await p.clock.setFixedTime(T(s)); }
export async function openDaily(p){
  await p.goto(URL); await p.getByRole('tab',{name:'每日挑战'}).click(); await waitIdle(p);
}
export const pane = p => p.locator('.mode-pane:not([hidden])');
export async function waitIdle(p){
  for (let i=0;i<200;i++){
    const busy = await pane(p).locator('.board').getAttribute('aria-busy').catch(()=>null);
    if (busy !== 'true') { await p.waitForTimeout(150); const b2 = await pane(p).locator('.board').getAttribute('aria-busy').catch(()=>null); if (b2!=='true') return; }
    await p.waitForTimeout(100);
  }
}
export async function card(p){
  const c = p.getByRole('region',{name:'今天的每日挑战'}).filter({visible:true}).first();
  return c.evaluate(e => ({ text: e.innerText.replace(/\s+/g,' '), date: e.dataset.date, done: e.dataset.done,
    streakVisible: [...e.querySelectorAll('output')].filter(o=>/连续/.test(o.getAttribute('aria-label')||'')).map(o=>({name:o.getAttribute('aria-label'), value:o.textContent, hidden: !o.checkVisibility()})) }));
}
export async function store(p){ return p.evaluate(()=>localStorage.getItem('swap-match.daily')); }
export async function seed(p, obj){ await p.evaluate(v=>localStorage.setItem('swap-match.daily', v), JSON.stringify(obj)); }
export async function dialog(p){
  const d = pane(p).locator('.overlay[role=dialog]').filter({visible:true});
  if (await d.count()===0) return null;
  return d.first().evaluate(e=>({kind:e.dataset.kind, text:e.innerText.replace(/\s+/g,' ')}));
}
async function grid(p){
  return pane(p).locator('.board button.tile').evaluateAll(es=>es.map(e=>{
    const m=(e.getAttribute('aria-label')||'').match(/第(\d+)行第(\d+)列/);
    return {r:+m[1]-1,c:+m[2]-1,color:e.dataset.color??null,kind:e.dataset.kind};
  }));
}
function bestMove(tiles){
  const G=Array.from({length:8},()=>Array(8).fill(null));
  for(const t of tiles) G[t.r][t.c]=t;
  const moves=[];
  const col=(g,r,c)=>g[r]?.[c]?.color ?? null;
  for(let r=0;r<8;r++)for(let c=0;c<8;c++)for(const [dr,dc] of [[0,1],[1,0]]){
    const r2=r+dr,c2=c+dc; if(r2>7||c2>7) continue;
    const a=G[r][c],b=G[r2][c2]; if(!a||!b) continue;
    let score=0;
    const special = k=>k && k!=='normal';
    if(a.color===null || b.color===null){ score=1000 + (special(a.kind)&&special(b.kind)?500:0); }
    else if(special(a.kind)&&special(b.kind)){ score=0; }
    const g=G.map(row=>row.slice()); g[r][c]=b; g[r2][c2]=a;
    let cleared=new Set(), bonus=0;
    for(const [pr,pc] of [[r,c],[r2,c2]]){
      const cl=col(g,pr,pc); if(cl===null) continue;
      let h=[[pr,pc]]; for(let x=pc-1;x>=0&&col(g,pr,x)===cl;x--)h.push([pr,x]); for(let x=pc+1;x<8&&col(g,pr,x)===cl;x++)h.push([pr,x]);
      let v=[[pr,pc]]; for(let y=pr-1;y>=0&&col(g,y,pc)===cl;y--)v.push([y,pc]); for(let y=pr+1;y<8&&col(g,y,pc)===cl;y++)v.push([y,pc]);
      for(const run of [h,v]) if(run.length>=3){ run.forEach(([y,x])=>{cleared.add(y*8+x); if(special(g[y][x].kind)) bonus+=60;}); if(run.length>=5) bonus+=300; else if(run.length===4) bonus+=80; }
      if(h.length>=3&&v.length>=3) bonus+=150;
    }
    if(cleared.size>0) score+= cleared.size*10 + bonus + Math.max(r,r2)*2;
    if(score>0) moves.push({r,c,r2,c2,score});
  }
  moves.sort((x,y)=>y.score-x.score);
  return moves[0];
}
export async function swapOnce(p, touch=false){
  const tiles=await grid(p); const m=bestMove(tiles); if(!m) throw new Error('no move');
  const t1=pane(p).locator('.board button.tile').filter({has: p.locator('xpath=.')}).locator(`xpath=self::*[contains(@aria-label,'第${m.r+1}行第${m.c+1}列')]`);
  const t2=pane(p).locator('.board button.tile').locator(`xpath=self::*[contains(@aria-label,'第${m.r2+1}行第${m.c2+1}列')]`);
  try { if(touch){ await t1.tap({timeout:8000,force:true}); await t2.tap({timeout:8000,force:true}); } else { await t1.click({timeout:8000,force:true}); await t2.click({timeout:8000,force:true}); } }
  catch(e){ note('click retry: '+e.message.split('\n')[0]); await p.bringToFront(); await waitIdle(p); await p.waitForTimeout(500);
    const sel = await pane(p).locator('.board button.tile[aria-pressed=true]').count();
    if (sel) { await pane(p).locator('.board button.tile[aria-pressed=true]').first().click({force:true}); await p.waitForTimeout(200); }
    return swapOnce(p,touch); }
  await p.waitForTimeout(250); await waitIdle(p);
}
export async function movesLeft(p){ return +(await pane(p).getByRole('status',{name:'剩余步数'}).textContent()); }
export async function score(p){ return +(await pane(p).getByRole('status',{name:'本局得分'}).textContent()); }
export async function playToEnd(p, touch=false){
  for(let i=0;i<60;i++){
    const d=await dialog(p); if(d) return d;
    await swapOnce(p, touch);
  }
  return dialog(p);
}
export function save(name, data){ fs.writeFileSync(`${EV}/${name}`, typeof data==='string'?data:JSON.stringify(data,null,2)); }
export async function shot(p, name){ await p.screenshot({path:`${EV}/${name}`, fullPage:true}); note(`screenshot ${name}`); }
