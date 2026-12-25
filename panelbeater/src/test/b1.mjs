export default async (pg,url,shot)=>{ await pg.goto(url+'index.html'); await pg.waitForFunction('window.booted',null,{timeout:60000});
 const r=await pg.evaluate(async()=>{ const nap=t=>new Promise(r=>setTimeout(r,t)); const t0=app.tick.bind(app); app.tick=()=>{}; app.set.quality='low'; app.applySet(); app.set.reel=false; const out=[];
  const wait=async s=>{ let n=0; while(app.state!==s&&n++<400) await nap(50); return app.state; };
  const run=(sec,stop)=>{ const e=app.ev; let t=0; while(t<sec){ app.fake(1/30); t+=1/30; if(stop&&stop()) break; } return t; };
  app.fake=dt=>{ const e=app.ev; if(app.state==='race') { e.sim.over||0; } const V=e.V.draw; e.V.draw=()=>{}; const src=app.stepFor; app.stepFor(dt); e.V.draw=V; };
  app.stepFor=dt=>{ const e=app.ev; if(app.state==='race') e.control(dt); e.frame(dt); if(app.state==='race'){ const d=e.players[0]; if(app.overT>0||(d.fin&&!app.cfg.split)||(d.out&&!e.sim.respawns)){ const all=e.players.every(q=>q.fin||q.out); if(all&&!(app.overT>0)) app.overT=d.fin?5:6; if(app.overT>0){ app.overT-=dt; if(app.overT<=0){ app.overT=0; app.finish(); } } } } };
  for(const id of ['c1a','c1c','c1a']){ app.startEvent(id); await wait('race'); const p=app.ev.players[0]; app.ev.sim.autopilot(p); const t=run(400,()=>app.state!=='race'); out.push(id+' ended at '+app.ev.sim.time.toFixed(1)+'s '+(p.fin?'finished P'+p.pos:p.out?'out':'NOT FINISHED')+' lap '+p.lap); run(20); out.push('  on results 20 s later: leftover countdown '+(app.overT||0).toFixed(1)); }
  return out; }); console.log(r.join('\n')); };
