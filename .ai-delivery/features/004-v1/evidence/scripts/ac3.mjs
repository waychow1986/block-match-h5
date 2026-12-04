import * as L from './lib.mjs'; import {complete,reloadDaily} from './common.mjs';
const b=await L.browser(); const out={};
const parts=(process.argv[2]||'abc');
if(parts.includes('a'))// (a) one page: D-1 first, then D
{ const ctx=await L.newCtx(b); const A=await ctx.newPage();
  await L.setTime(A,'2026-12-03T23:30'); await A.goto(L.URL);
  const s={v:1,days:{'2026-12-01':{best:2600,done:true},'2026-12-02':{best:2700,done:true}},streak:{last:'2026-12-02',current:10,longest:11}};
  await L.seed(A,s); await L.openDaily(A); out.a_seed=s; out.a_open=await L.card(A);
  const d1=await complete(A); out.a_Dm1={dialog:d1,card:await L.card(A),store:JSON.parse(await L.store(A))};
  await L.shot(A,'ac3a-01-onepage-Dm1-completed.png');
  await L.setTime(A,'2026-12-04T10:00'); await A.getByRole('button',{name:'再玩一次'}).click(); await L.waitIdle(A);
  out.a_D_open=await L.card(A);
  const d2=await complete(A); out.a_D={dialog:d2,card:await L.card(A),store:JSON.parse(await L.store(A))};
  await L.shot(A,'ac3a-02-onepage-D-completed.png');
  await reloadDaily(A); out.a_reload=await L.card(A); await L.shot(A,'ac3a-03-onepage-reloaded.png');
  await ctx.close(); }
// (b) two pages: page A finishes D-1 after midnight first, then page B completes D; L=15
if(parts.includes('b'))for(let att=1;att<=3;att++){ const ctx=await L.newCtx(b); const A=await ctx.newPage();
  await L.setTime(A,'2026-12-03T23:30'); await A.goto(L.URL);
  const s={v:1,days:{'2026-12-01':{best:2600,done:true},'2026-12-02':{best:2700,done:true}},streak:{last:'2026-12-02',current:10,longest:15}};
  await L.seed(A,s); await L.openDaily(A); out.b_seed=s;
  await L.swapOnce(A); await L.setTime(A,'2026-12-04T00:10');
  const B=await ctx.newPage(); await L.setTime(B,'2026-12-04T00:10'); await L.openDaily(B); out.b_B_open=await L.card(B);
  await A.bringToFront(); const dA=await L.playToEnd(A);
  out.b_A_Dm1={attempt:att,dialog:dA,card:await L.card(A),store:JSON.parse(await L.store(A))};
  if(dA.kind!=='dailyCleared'){ L.note('ac3b page A failed, retry'); await ctx.close(); continue; }
  await L.shot(A,'ac3b-01-pageA-Dm1-completed-after-midnight.png');
  await B.bringToFront(); const dB=await complete(B);
  out.b_B_D={dialog:dB,card:await L.card(B),store:JSON.parse(await L.store(B))};
  await L.shot(B,'ac3b-02-pageB-D-completed.png');
  await A.bringToFront(); await reloadDaily(A); out.b_A_reload=await L.card(A); await L.shot(A,'ac3b-03-pageA-reloaded.png');
  await ctx.close(); break; }
// AC-4 non-adjacent earlier day: A starts 12-02 game, B completes 12-04 and 12-05, then A completes 12-02
if(parts.includes('c'))for(let att=1;att<=3;att++){ const ctx=await L.newCtx(b); const A=await ctx.newPage();
  await L.setTime(A,'2026-12-02T23:50'); await L.openDaily(A); out.c_A_open=await L.card(A);
  await L.swapOnce(A);
  const B=await ctx.newPage(); await L.setTime(B,'2026-12-04T10:00'); await L.openDaily(B);
  const d1=await complete(B); out.c_B_D={dialog:d1};
  await L.setTime(B,'2026-12-05T10:00'); await reloadDaily(B); const d2=await complete(B);
  out.c_B_Dp1={dialog:d2,card:await L.card(B),store:JSON.parse(await L.store(B))};
  await L.shot(B,'ac4-01-pageB-D-and-Dplus1-completed.png');
  await L.setTime(A,'2026-12-05T10:10'); await A.bringToFront(); const dA=await L.playToEnd(A);
  out.c_A_Dm2={attempt:att,dialog:dA,card:await L.card(A),store:JSON.parse(await L.store(A))};
  if(dA.kind!=='dailyCleared'){ L.note('ac4 page A failed, retry'); await ctx.close(); continue; }
  await L.shot(A,'ac4-02-pageA-Dm2-completed-late.png');
  await B.bringToFront(); await reloadDaily(B); out.c_B_reload=await L.card(B); await L.shot(B,'ac4-03-pageB-reloaded.png');
  await ctx.close(); break; }
L.save(`ac3-ac4-${parts}-data.json`,out); L.save(`ac3-ac4-${parts}-log.txt`,L.log.join('\n'));
console.log(JSON.stringify(out,null,1)); await b.close();
