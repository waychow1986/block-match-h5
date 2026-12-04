import * as L from './lib.mjs';
export async function complete(p,touch=false){
  let d=await L.playToEnd(p,touch); let t=1;
  while(d.kind!=='dailyCleared'&&t<4){ await p.getByRole('button',{name:'再试一次'}).click(); await L.waitIdle(p); d=await L.playToEnd(p,touch); t++; }
  return d;
}
export async function reloadDaily(p){ await p.reload(); await p.getByRole('tab',{name:'每日挑战'}).click(); await L.waitIdle(p); }
