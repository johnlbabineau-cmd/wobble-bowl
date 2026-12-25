import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs'; import http from 'http'; import fs from 'fs'; import path from 'path';
const root=path.resolve(process.env.ROOT||'site'); const mt={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css'};
const srv=http.createServer((q,r)=>{ const f=path.join(root,decodeURIComponent(q.url.split('?')[0]).replace(/\/$/,'/index.html')); fs.readFile(f,(e,d)=>{ if(e){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':mt[path.extname(f)]||'application/octet-stream'}); r.end(d); }); }).listen(0);
const port=srv.address().port; const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const script=(await import(path.resolve(process.argv[2]))).default; const [w,h]=(process.env.SZ||'1280x720').split('x').map(Number);
const cx=await b.newContext({viewport:{width:w,height:h}}); const pg=await cx.newPage(); pg.on('console',m=>{const t=m.text(); if(!/GPU stall|swiftshader|GL Driver/i.test(t)) console.log('[c]',t.slice(0,600));}); pg.on('pageerror',e=>console.log('[err]',e.stack?.slice(0,700)));
try{ await script(pg,`http://localhost:${port}/`,async(n)=>{ await pg.screenshot({path:`/home/claude/game/shots/${n}.jpg`,type:'jpeg',quality:82,timeout:120000}); console.log('shot',n); }); }catch(e){console.log('FAIL',e.message.slice(0,900));}
await b.close(); srv.close();
