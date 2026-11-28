import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
const token='test-only-'+ 'x'.repeat(40);
test('HTTP authentication, session and rate limit',async t=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',RENDER:'false',ADMIN_TOKEN:token,FIREBASE_SERVICE_ACCOUNT_JSON:''},stdio:'ignore'});
 t.after(()=>{child.kill()});
 const base='http://127.0.0.1:'+port;
 let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}
 assert.ok(ready,'server ready');
 const headers={authorization:'Bearer '+token,'content-type':'application/json'};
 assert.equal((await fetch(base+'/api/status')).status,401);
 assert.equal((await fetch(base+'/api/storage/backup')).status,401);
 assert.equal((await fetch(base+'/api/status',{headers})).status,200);
 assert.equal((await fetch(base+'/api/session',{method:'POST',headers:{...headers,'sec-fetch-site':'cross-site'},body:'{}'})).status,403);
 const login=await fetch(base+'/api/session',{method:'POST',headers,body:'{}'});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 assert.match(login.headers.get('set-cookie'),/HttpOnly/i);
 for(let i=0;i<20;i++)assert.equal((await fetch(base+'/api/status',{headers:{authorization:'Bearer invalid'}})).status,401);
 const blocked=await fetch(base+'/api/status',{headers});assert.equal(blocked.status,429);assert.ok(Number(blocked.headers.get('retry-after'))>0);
 assert.equal((await fetch(base+'/api/status',{headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/api/logout',{method:'POST',headers:{cookie}})).status,200);
 assert.equal((await fetch(base+'/api/status',{headers:{cookie}})).status,429);
});
