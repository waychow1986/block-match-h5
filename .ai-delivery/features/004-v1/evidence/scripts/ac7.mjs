import * as L from './lib.mjs'; import {complete,reloadDaily} from './common.mjs';
const b=await L.browser(); const out={};
{ const ctx=await L.newCtx(b); const A=await ctx.newPage();
  await L.setTime(A,'2026-12-04T10:00'); await A.goto(L.URL);
  const s={v:1,days:{'2026-12-03':{best:2600,done:true},'2026-12-04':{best:2800,done:true}},streak:{last:'2026-12-04',current:10,longest:15}};
  await L.seed(A,s); out.a_seed=s; await L.openDaily(A); out.a_open=await L.card(A); out.a_store_after_open=await L.store(A);
  await L.shot(A,'ac7a-01-old-record-opened.png');
  await reloadDaily(A); out.a_reload=await L.card(A); out.a_store_after_reload=await L.store(A);
  await L.setTime(A,'2026-12-05T10:00'); await reloadDaily(A); out.a_Dp1_open=await L.card(A);
  out.a_Dp1={dialog:await complete(A),card:await L.card(A),store:JSON.parse(await L.store(A))};
  await L.shot(A,'ac7a-02-next-day-completed.png'); await ctx.close(); }
{ const ctx=await L.newCtx(b); const A=await ctx.newPage();
  await L.setTime(A,'2026-12-04T10:00'); await A.goto(L.URL);
  const s={v:1,days:{'2026-12-02':{best:2600,done:true},'2026-12-03':{best:2650,done:true},'2026-12-04':{best:2800,done:true}},streak:{last:'2026-12-03',current:1,longest:10}};
  await L.seed(A,s); out.b_seed=s; await L.openDaily(A); out.b_open=await L.card(A); out.b_store_after_open=await L.store(A);
  await L.shot(A,'ac7b-01-reduced-old-record-opened.png');
  await L.setTime(A,'2026-12-05T10:00'); await reloadDaily(A);
  out.b_Dp1={dialog:await complete(A),card:await L.card(A),store:JSON.parse(await L.store(A))};
  await L.shot(A,'ac7b-02-next-day-completed.png'); await ctx.close(); }
L.save('ac7-data.json',out); console.log(JSON.stringify(out,null,1)); await b.close();
