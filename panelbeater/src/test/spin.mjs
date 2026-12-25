// skid pad: what each car does when provoked, on a flat surface, with the assists a player has by default
globalThis.localStorage={getItem(){return null},setItem(){}};
const { World, Car } = await import('../site/js/physics.js'); const { CAR } = await import('../site/js/specs.js');
const A=JSON.parse(process.env.A||'{}'), ids=(process.argv[2]||'dray,kaida,stallard,halden,pico,vesper').split(','), surfs=(process.argv[3]||'0,1').split(',').map(Number);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)), clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), dt=1/120, D=180/Math.PI;
export function rig(id,sf,v0,as={}){ const W=new World(); W.terrain={height(){this.nx=0;this.ny=1;this.nz=0;return 0;},nx:0,ny:1,nz:0,surf:()=>sf}; const c=new Car(CAR[id]); Object.assign(c.assist,{abs:true,tc:.5,stab:.4,steer:1,save:.8},A,as); W.add(c); c.place(0,c.cg+.02,0,0); for(let i=0;i<90;i++) W.step(dt); c.vz=v0; for(const w of c.wheels) w.omega=v0/w.r; c.gear=v0>24?3:v0>12?2:1; for(let i=0;i<24;i++){ c.throttle=.3; W.step(dt); } return [W,c]; }
const slide=c=>{ const v=Math.hypot(c.vx,c.vz); return v<1.5?0:wrap(Math.atan2(c.vx,c.vz)-Math.atan2(c.R[6],c.R[8])); };
function man(id,sf,v0,T,f,as){ const [W,c]=rig(id,sf,v0,as); let S=0,yaw=0,mx=0,ang=0,spin=0,t10=0,peak=0; const st={}; const h0=Math.atan2(c.R[6],c.R[8]); let h=h0,tot=0; for(let k=0;k<T*120;k++){ const t=k*dt,o=f(t,c,slide(c),st); const fa=clamp((c.speed-8)/30,0,1), tgt=o.s||0, rate=(tgt===0||Math.sign(tgt)!==Math.sign(S))?9-fa*2:4.6-fa*2.2; S+=clamp(tgt-S,-rate*dt,rate*dt); c.steerIn=S; c.throttle=o.g||0; c.brake=o.b||0; c.handbrake=o.h||0; W.step(dt); const n=Math.atan2(c.R[6],c.R[8]); tot+=wrap(n-h); h=n; const s=Math.abs(slide(c)); if(s>mx) mx=s; if(s>1.75&&!spin) spin=t; peak=Math.max(peak,Math.abs(c.wy)); } return {mx:mx*D,spin,tot:tot*D,peak,v:c.speed}; }
const P=r=>`${r.spin?'SPUN '+r.spin.toFixed(1)+'s':'max '+r.mx.toFixed(0).padStart(3)+'° '}`.padEnd(10);
const isMain=process.argv[1].endsWith('spin.mjs'); if(isMain) for(const sf of surfs) for(const id of ids){ const s=CAR[id];
 const pw=man(id,sf,14,5,(t)=>({s:1,g:1})); // foot down, lock on, never corrected
 const lift=man(id,sf,24,3.5,(t)=>({s:1,g:t<.7?1:0})); // lift off halfway in
 const flick=man(id,sf,20,4,(t)=>({s:t<.5?-1:1,g:1})); // Scandinavian flick
 const hand=man(id,sf,17,3,(t)=>({s:1,g:0,h:t>.25&&t<1.2?1:0}));
 const corr=man(id,sf,14,5,(t,c,d)=>({s:t<1.1?1:clamp((d)*3.2,-1,1)>.25?1:(d*3.2<-.25?-1:0),g:Math.abs(d)>.55?.15:.6})); // driver catches it: steer into the slide, ease off
 const hold=man(id,sf,14,6,(t,c,d)=>({s:t<1?1:(Math.abs(d)>.6?-1:Math.abs(d)<.4?1:0)*1,g:1})); // keyboard drift
 const turn=man(id,sf,20,1.2,(t)=>({s:1,g:.35}));
 const don=man(id,sf,2,6,(t)=>({s:1,g:1}));
 const react=man(id,sf,14,6,(t,c,d,st)=>{ st.q=(st.q||[]); st.q.push(d); const o=st.q[Math.max(0,st.q.length-24)]; if(Math.abs(o)>.42) st.c=1; if(st.c&&Math.abs(o)<.1) st.c=2; return st.c===2?{s:0,g:.5}:st.c?{s:Math.sign(o),g:.0}:{s:1,g:1}; });
 const str=man(id,sf,3,5,(t)=>({s:0,g:1}));
 const brk=man(id,sf,22,2.6,(t)=>({s:1,g:0,b:t>.35&&t<1.1?.6:0}));
 console.log(sf?'dirt  ':'tarmac',id.padEnd(9),s.drive,'|pwr',P(pw),'|lift',P(lift),'|trail brake',P(brk),'|flick',P(flick),'|hbrake',P(hand),'|steer into it',P(react),'|held drift',P(hold),'|turn-in',turn.tot.toFixed(0)+'°','|donut',(Math.abs(don.tot)/360).toFixed(1),'|straight',str.mx.toFixed(1)+'°'); }
