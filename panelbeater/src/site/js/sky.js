// Sky dome, sun and weather presets. The sky is also what the cars reflect.
import * as THREE from '../lib/three.module.min.js';
export const TIMES = {
  day:   { name: 'Fair and bright', sun: [.45, .72, .35], sunC: [1, .94, .84], sunI: 3.4, amb: 1.05, top: [.1, .3, .72], hor: [.62, .78, .92], fogC: [.68, .79, .88], fog: .0016, cloud: .34, exp: 1.0 },
  gold:  { name: 'Low sun', sun: [-.72, .26, .5], sunC: [1, .68, .38], sunI: 3.6, amb: .85, top: [.2, .32, .58], hor: [1.0, .72, .46], fogC: [.93, .72, .52], fog: .0028, cloud: .5, exp: 1.02 },
  grey:  { name: 'Overcast', sun: [.3, .8, -.4], sunC: [.9, .94, 1], sunI: 1.5, amb: 1.5, top: [.46, .52, .6], hor: [.72, .75, .78], fogC: [.7, .73, .76], fog: .0036, cloud: .95, exp: 1.02 },
  rain:  { name: 'Rain', sun: [.3, .8, -.4], sunC: [.75, .84, .95], sunI: .9, amb: 1.25, top: [.27, .31, .37], hor: [.48, .52, .56], fogC: [.47, .51, .55], fog: .0062, cloud: 1, exp: 1.05, wet: 1, rain: 1 },
  fog:   { name: 'Thick fog', sun: [.35, .55, .4], sunC: [1, .96, .9], sunI: .7, amb: 1.35, top: [.6, .63, .66], hor: [.74, .76, .78], fogC: [.73, .75, .77], fog: .021, cloud: 1, exp: 1.0 },
  storm: { name: 'Thunderstorm', sun: [.3, .8, -.4], sunC: [.6, .7, .9], sunI: .62, amb: .62, top: [.07, .085, .13], hor: [.2, .23, .29], fogC: [.17, .195, .25], fog: .0064, cloud: 1, exp: 1.14, wet: 1, rain: 1, lights: 1, storm: 1 },
  dusk:  { name: 'Dusk under lights', sun: [.8, .12, -.4], sunC: [1, .5, .32], sunI: 1.1, amb: .62, top: [.09, .1, .26], hor: [.85, .42, .34], fogC: [.42, .29, .33], fog: .0032, cloud: .55, exp: 1.12, lights: 1 },
  night: { name: 'Night under lights', sun: [.2, .9, .3], sunC: [.86, .92, 1], sunI: 1.25, amb: .3, top: [.012, .018, .045], hor: [.05, .06, .11], fogC: [.035, .042, .07], fog: .0042, cloud: .35, exp: 1.22, lights: 1, night: 1 },
  snow:  { name: 'Snowfall', sun: [.35, .6, .3], sunC: [.92, .95, 1], sunI: 1.5, amb: 1.45, top: [.55, .62, .7], hor: [.82, .85, .88], fogC: [.8, .83, .87], fog: .0068, cloud: 1, exp: .95, snow: 1 },
  haze:  { name: 'Desert heat', sun: [.5, .78, -.2], sunC: [1, .92, .76], sunI: 3.9, amb: 1.0, top: [.2, .42, .72], hor: [.92, .84, .7], fogC: [.9, .81, .67], fog: .003, cloud: .14, exp: .96 },
};
export function makeSky(t) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: new THREE.Vector3(...t.sun).normalize() }, sunC: { value: new THREE.Color(...t.sunC) }, top: { value: new THREE.Color(...t.top) }, hor: { value: new THREE.Color(...t.hor) }, cloud: { value: t.cloud }, night: { value: t.night ? 1 : 0 }, time: { value: 0 }, env: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun,sunC,top,hor; uniform float cloud,night,time,env;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+vec2(7.3,1.7); a*=.5; } return s; }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(hor,top,pow(1.-exp(-y*3.2),.9)); float s=max(dot(v,sun),0.);
        c+=sunC*(pow(s,8.)*.16+pow(s,64.)*.35)*(1.-night*.9)*(1.-cloud*.6); if(night<.5) c+=sunC*smoothstep(.9993,.9997,s)*18.*(1.-smoothstep(.8,1.,cloud));
        if(v.y>.01){ vec2 p=v.xz/(v.y+.12)*1.15+time*.004; float q=fb(p+fb(p*1.7)*.5); float cv=smoothstep(1.02-cloud*.72,1.32-cloud*.62,q+.28); float lit=fb(p+sun.xz*.22+3.); vec3 cc=mix(hor*.72+sunC*.1, vec3(1.)*mix(.95,.6,cloud)+sunC*.18, smoothstep(.62,.3,lit)); cc=mix(cc, mix(top,hor,.5)*1.4, night); c=mix(c,cc,cv*smoothstep(.01,.16,v.y)*.92); }
        if(night>.5){ vec2 g=v.xz/(v.y+.4)*90.; float st=step(.9965,h(floor(g)))*smoothstep(.3,.0,length(fract(g)-.5)); c+=vec3(st)*.8*step(.05,v.y); vec3 m=normalize(vec3(-.5,.45,.6)); float q=dot(v,m); c+=vec3(.95,.95,.85)*smoothstep(.9991,.9994,q)*1.6+vec3(.2,.22,.3)*pow(max(q,0.),90.)*.5; }
        if(v.y<0.) c=mix(hor,hor*.42,smoothstep(0.,-.25,v.y)*env); gl_FragColor=vec4(c,1.); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}
