// Seeded synthetic backtest: 8 symbols, regime-switching drift/vol, costs.
// Compares strategy vs equal-weight always-invested baseline.
import { targetWeights } from '../strategy/strategy.js';

function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/2**32}}
function gauss(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}

function runPath(seed, bars=1500, costBps=10){
  const r=rng(seed), N=8;
  const prices=Array.from({length:N},()=>[100]);
  const drift=new Array(N).fill(0), vol=new Array(N).fill(0.01);
  let w=new Array(N).fill(0), eq=1, eqBase=1, turn=0;
  const rets=[], retsBase=[];
  for(let t=1;t<bars;t++){
    if(t%336===0) for(let i=0;i<N;i++){drift[i]=(r()-0.46)*0.0012; vol[i]=0.004+r()*0.016;}
    const step=[];
    for(let i=0;i<N;i++){
      const common=gauss(r)*0.004;
      const ret=drift[i]+common+gauss(r)*vol[i];
      step.push(ret); prices[i].push(prices[i][t-1]*Math.exp(ret));
    }
    if(t>360 && t%6===0){ // rebalance every 6h to limit costs
      const target=targetWeights(prices.map(p=>p.slice(-800)), w);
      turn+=target.reduce((a,x,i)=>a+Math.abs(x-w[i]),0);
      w=target;
    }
    if(t>360){
      const gross=w.reduce((a,x)=>a+x,0);
      const port=w.reduce((a,x,i)=>a+x*step[i],0);
      rets.push(port); eq*=Math.exp(port);
      const base=step.reduce((a,x)=>a+x,0)/N;
      retsBase.push(base); eqBase*=Math.exp(base);
    }
  }
  // apply turnover cost to equity approximately
  eq*=Math.exp(-turn*costBps/1e4);
  const sharpe=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;
    const sd=Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/(a.length-1));
    return sd>0? m/sd*Math.sqrt(24*365):0};
  return {sharpe:sharpe(rets), base:sharpe(retsBase), eq, eqBase, turn};
}

let wins=0, sS=0,sB=0;
const P=64;
for(let i=0;i<P;i++){const r=runPath(1000+i*77); sS+=r.sharpe; sB+=r.base; if(r.sharpe>r.base)wins++;}
console.log(`paths=${P} strategy avg Sharpe=${(sS/P).toFixed(3)} baseline=${(sB/P).toFixed(3)} winRate=${(wins/P*100).toFixed(0)}%`);

// unit checks
const flat=Array.from({length:8},()=>Array(400).fill(100));
const w=targetWeights(flat);
console.assert(w.length===8 && w.every(x=>x>=0&&x<=0.35), 'caps');
console.assert(w.reduce((a,b)=>a+b,0)<=1.0001,'gross');
console.assert(targetWeights([[],[]]).every(x=>x===0),'empty safe');
console.log('unit checks passed, flat weights=',w.map(x=>x.toFixed(3)).join(','));
