import * as L from './lib.mjs';
const mobile = process.argv[2]==='mobile'; const tag = mobile?'m':'d'; const touch=mobile;
const pre = `ac1-${tag}`;
const b=await L.browser();
const out={};
for(let attempt=1; attempt<=3; attempt++){
  L.note(`${pre} attempt ${attempt}`);
  const ctx=await L.newCtx(b,mobile);
  const A=await ctx.newPage();
  await L.setTime(A,'2026-12-03T23:30'); await A.goto(L.URL);
  const seedRec={v:1,days:{'2026-12-01':{best:2600,done:true},'2026-12-02':{best:2700,done:true}},streak:{last:'2026-12-02',current:10,longest:11}};
  await L.seed(A, seedRec); await L.openDaily(A);
  out.seed=seedRec;
  out.A_before=await L.card(A);
  await L.swapOnce(A,touch);
  out.A_after1move={card:await L.card(A), moves:await L.movesLeft(A), score: await L.score(A)};
  await L.shot(A,`${pre}-01-pageA-2312-03-2330-one-move.png`);
  // midnight passes
  await L.setTime(A,'2026-12-04T00:10');
  const B=await ctx.newPage(); await L.setTime(B,'2026-12-04T00:10'); await L.openDaily(B);
  out.B_open=await L.card(B);
  await A.bringToFront(); await A.waitForTimeout(500);
  out.A_after_midnight={card:await L.card(A), moves:await L.movesLeft(A)};
  await B.bringToFront();
  let dB=await L.playToEnd(B,touch);
  let tries=1; while(dB.kind!=='dailyCleared' && tries<4){ await B.getByRole('button',{name:'再试一次'}).click(); await L.waitIdle(B); dB=await L.playToEnd(B,touch); tries++; }
  out.B_complete_D={dialog:dB, card:await L.card(B), store: JSON.parse(await L.store(B))};
  await L.shot(B,`${pre}-02-pageB-D-completed.png`);
  await A.bringToFront();
  const dA=await L.playToEnd(A,touch);
  out.A_complete_Dm1={dialog:dA, card:await L.card(A), store: JSON.parse(await L.store(A))};
  if(dA.kind!=='dailyCleared'){ L.note(`${pre} page A did not reach target (${dA.text}); retry scenario`); await ctx.close(); continue; }
  await L.shot(A,`${pre}-03-pageA-Dm1-completed.png`);
  // close dialog on A to see card
  await B.bringToFront();
  out.B_stale_before_refresh=await L.card(B);
  await B.getByRole('button',{name:'再玩一次'}).click(); await L.waitIdle(B);
  await L.swapOnce(B,touch);
  out.B_after_next_record={card:await L.card(B), store: JSON.parse(await L.store(B))};
  await L.shot(B,`${pre}-04-pageB-after-next-record.png`);
  await B.reload(); await B.getByRole('tab',{name:'每日挑战'}).click(); await L.waitIdle(B);
  out.B_after_reload=await L.card(B);
  await L.shot(B,`${pre}-05-pageB-reloaded.png`);
  const C=await ctx.newPage(); await L.setTime(C,'2026-12-04T00:20'); await L.openDaily(C);
  out.C_new_page=await L.card(C);
  await L.shot(C,`${pre}-06-pageC-new.png`);
  await C.close();
  // AC-2: D+1
  await L.setTime(B,'2026-12-05T10:00'); await B.reload(); await B.getByRole('tab',{name:'每日挑战'}).click(); await L.waitIdle(B);
  out.Dp1_open=await L.card(B);
  let d2=await L.playToEnd(B,touch); tries=1; while(d2.kind!=='dailyCleared'&&tries<4){ await B.getByRole('button',{name:'再试一次'}).click(); await L.waitIdle(B); d2=await L.playToEnd(B,touch); tries++; }
  out.Dp1_complete={dialog:d2, card:await L.card(B), store: JSON.parse(await L.store(B))};
  await L.shot(B,`${pre}-07-Dplus1-completed.png`);
  await B.reload(); await B.getByRole('tab',{name:'每日挑战'}).click(); await L.waitIdle(B);
  out.Dp1_reload=await L.card(B);
  await L.shot(B,`${pre}-08-Dplus1-reloaded.png`);
  await ctx.close(); break;
}
L.save(`${pre}-data.json`, out); L.save(`${pre}-log.txt`, L.log.join('\n'));
console.log(JSON.stringify(out,null,1));
await b.close();
