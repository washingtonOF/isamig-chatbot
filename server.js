import express from 'express';
import {simulate} from './lib/simulation.js';
import {timingSafeEqual,createHmac,randomBytes} from 'node:crypto';
const app=express();
const token=process.env.ADMIN_TOKEN;
if(!token||token.length<32)throw new Error('ADMIN_TOKEN must contain at least 32 characters');
app.disable('x-powered-by');
app.use((req,res,next)=>{
 res.set('X-Content-Type-Options','nosniff');
 res.set('X-Frame-Options','DENY');
 res.set('Referrer-Policy','no-referrer');
 res.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 next();
});
app.get('/health',(_,res)=>res.json({ok:true}));
const revoked=new Map();
function session(req){const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('isamig_session='))?.slice(15)||'';const [id,expiry,sig]=raw.split('.');if(!id||!expiry||!sig||Number(expiry)<=Date.now()||revoked.has(id))return null;const expected=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');return /^[a-f0-9]{64}$/.test(sig)&&Number.isSafeInteger(Number(expiry))&&timingSafeEqual(Buffer.from(sig),Buffer.from(expected))?{id,expiry:Number(expiry)}:null}
const authFailures=new Map();
const authWindow=15*60*1000;
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store');
 if(session(req))return next();
 const now=Date.now(),key=req.ip||'unknown';
 for(const [ip,v] of authFailures)if(v.until<=now)authFailures.delete(ip);
 let entry=authFailures.get(key);
 if(entry&&entry.count>=20){res.set('Retry-After',String(Math.ceil((entry.until-now)/1000)));return res.sendStatus(429)}
 const supplied=Buffer.from(req.get('authorization')||'');
 const expected=Buffer.from('Bearer '+token);
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){
 if(!entry){if(authFailures.size>=10000){res.set('Retry-After','60');return res.sendStatus(429)}entry={count:0,until:now+authWindow};authFailures.set(key,entry)}
 entry.count++;return res.sendStatus(401);
 }
 authFailures.delete(key);
 next();
});
app.use('/api',(req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);next()});
app.use('/api',express.json({limit:'128kb'}));
app.post('/api/session',(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const supplied=Buffer.from(req.get('authorization')||'');const expected=Buffer.from('Bearer '+token);if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);const remember=req.body?.remember===true,ttl=remember?2592000000:43200000,id=randomBytes(24).toString('hex'),expiry=Date.now()+ttl,sig=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');res.cookie('isamig_session',id+'.'+expiry+'.'+sig,{httpOnly:true,secure:process.env.RENDER==='true',sameSite:'strict',path:'/',...(remember?{maxAge:ttl}:{})});res.json({ok:true})});
app.post('/api/logout',(req,res)=>{const s=session(req);if(s)revoked.set(s.id,s.expiry);for(const [id,expiry] of revoked)if(expiry<Date.now())revoked.delete(id);res.clearCookie('isamig_session',{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.RENDER==='true'});res.json({ok:true})});
app.get('/api/status',(req,res)=>res.json({state:'disconnected',mode:'simulation',provider:'meta-cloud-planned',sessionExpiresAt:session(req)?.expiry??null}));
app.get('/api/storage/status',async(req,res)=>{try{const {checkFirestore}=await import('./lib/firestore.js');res.json(await checkFirestore())}catch(err){const code=String(err?.code||'');const message=String(err?.message||'');const reason=message.includes('project mismatch')?'PROJECT_MISMATCH':err instanceof SyntaxError?'INVALID_JSON':code==='5'||code==='NOT_FOUND'?'DATABASE_NOT_FOUND':code==='7'||code==='PERMISSION_DENIED'?'PERMISSION_DENIED':code==='16'||code==='UNAUTHENTICATED'||message.includes('invalid_grant')?'INVALID_CREDENTIAL': 'CONNECTION_ERROR';res.status(503).json({configured:Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),reachable:false,reason})}});
app.get('/api/storage/agent',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('settings').doc('agent').get();res.json({agent:snap.exists?snap.data():null})}catch{res.sendStatus(503)}});
app.put('/api/storage/agent',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {name,instructions,enabled}=req.body||{};if(typeof name!=='string'||!name.trim()||name.length>120||typeof instructions!=='string'||instructions.length>4000||typeof enabled!=='boolean')return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);await db.collection('settings').doc('agent').set({name:name.trim(),instructions,enabled,updatedAt:new Date().toISOString()});res.json({ok:true})}catch{res.sendStatus(503)}});
app.get('/api/storage/contacts',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('contacts').get();res.json({contacts:snap.exists?snap.data().contacts:[],revision:snap.exists?snap.data().revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/contacts',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {contacts,revision}=req.body||{};if(!Array.isArray(contacts)||contacts.length>100||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);const ids=new Set(),phones=new Set(),clean=[];for(const c of contacts){if(!c||typeof c.id!=='string'||c.id.length>120||!c.id||ids.has(c.id)||typeof c.a!=='string'||!c.a.trim()||c.a.length>120||typeof c.b!=='string'||c.b.length>120)return res.sendStatus(400);ids.add(c.id);let phone=c.b.replace(/[^0-9]/g,'');if(phone.length===10||phone.length===11)phone='55'+phone;if(/^55[1-9][0-9][0-9]{8,9}$/.test(phone)){if(phones.has(phone))return res.sendStatus(400);phones.add(phone)}const row={id:c.id,a:c.a.trim(),b:c.b,tag:typeof c.tag==='string'?c.tag.slice(0,120):'',optOut:c.optOut===true};if(typeof c.consentDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(c.consentDate)&&c.consentDate<=new Date().toISOString().slice(0,10))row.consentDate=c.consentDate;clean.push(row)}try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('contacts');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{contacts:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.get('/api/storage/conversations',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('conversations').get();res.json(snap.exists?{threads:snap.data().threads,revision:snap.data().revision}:{threads:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/conversations',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {threads,revision}=req.body||{};if(!Array.isArray(threads)||threads.length<1||threads.length>100||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);const ids=new Set(),clean=[];for(const t of threads){if(!t||!(typeof t.id==='string'||Number.isSafeInteger(t.id))||String(t.id).length>150||ids.has(String(t.id))||typeof t.name!=='string'||!t.name.trim()||t.name.length>120||!['Automático','Humano','Encerrado'].includes(t.mode)||!['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'].includes(t.stage)||!Array.isArray(t.messages)||t.messages.length>100)return res.sendStatus(400);ids.add(String(t.id));const messages=[];for(const m of t.messages){if(!m||typeof m.sent!=='boolean'||typeof m.text!=='string'||m.text.length>2000)return res.sendStatus(400);messages.push({sent:m.sent,text:m.text,...(typeof m.campaignKey==='string'&&m.campaignKey.length<=500?{campaignKey:m.campaignKey}:{})})}const notes=t.notes??[];if(!Array.isArray(notes)||notes.length>50||notes.some(n=>!n||typeof n.text!=='string'||!n.text.trim()||n.text.length>1000||typeof n.date!=='string'||n.date.length>40||!Number.isFinite(Date.parse(n.date))))return res.sendStatus(400);const stageHistory=t.stageHistory??[];const allowedStages=['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'];if(!Array.isArray(stageHistory)||stageHistory.length>100||stageHistory.some(e=>!e||!allowedStages.includes(e.from)||!allowedStages.includes(e.to)||typeof e.date!=='string'||e.date.length>40||!Number.isFinite(Date.parse(e.date))))return res.sendStatus(400);if(t.followupAt!=null&&(typeof t.followupAt!=='string'||t.followupAt.length>40||!Number.isFinite(Date.parse(t.followupAt))))return res.sendStatus(400);clean.push({id:t.id,name:t.name,mode:t.mode,stage:t.stage,optOut:t.optOut===true,messages,notes:notes.map(n=>({text:n.text,date:n.date})),tags:Array.isArray(t.tags)?[...new Set(t.tags.filter(v=>typeof v==='string').map(v=>v.trim().slice(0,40)).filter(Boolean))].slice(0,10):[],priority:t.priority===true,followupAt:t.followupAt??null,stageHistory:stageHistory.map(e=>({from:e.from,to:e.to,date:e.date}))})}try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('conversations');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{threads:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.get('/api/storage/campaigns',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('campaigns').get();res.json(snap.exists?{campaigns:snap.data().campaigns,revision:snap.data().revision}:{campaigns:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/campaigns',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {campaigns,revision}=req.body||{};if(!Array.isArray(campaigns)||campaigns.length>100||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);const valid=(v,n)=>typeof v==='string'&&v.length<=n;const clean=[];for(const c of campaigns){if(!c||!valid(c.name,120)||!valid(c.message,2000)||!valid(c.date,40)||!Number.isFinite(Date.parse(c.date))||!Number.isSafeInteger(c.count)||c.count<1||c.count>100)return res.sendStatus(400);const row={name:c.name,message:c.message,date:c.date,count:c.count};if(c.recipients!==undefined){if(!Array.isArray(c.recipients)||c.recipients.length!==c.count)return res.sendStatus(400);const ids=new Set();row.recipients=[];for(const r of c.recipients){if(!r||!valid(r.id,150)||!r.id||ids.has(r.id)||!valid(r.name,120)||!valid(r.message,2000))return res.sendStatus(400);ids.add(r.id);row.recipients.push({id:r.id,name:r.name,message:r.message,status:'simulado'})}}clean.push(row)}try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('campaigns');const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{campaigns:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
app.get('/api/storage/library/:kind',async(req,res)=>{const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc(kind).get();res.json(snap.exists?{items:snap.data().items,revision:snap.data().revision}:{items:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/library/:kind',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);const {items,revision}=req.body||{};if(!Array.isArray(items)||items.length>100||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);const ids=new Set(),clean=[];for(const i of items){if(!i||typeof i.id!=='string'||!i.id||i.id.length>120||ids.has(i.id)||typeof i.a!=='string'||!i.a.trim()||i.a.length>120||typeof i.b!=='string'||!i.b.trim()||i.b.length>2000)return res.sendStatus(400);ids.add(i.id);clean.push({id:i.id,a:i.a.trim(),b:i.b.trim()})}try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc(kind);const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{items:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
app.get('/api/storage/backup',async(req,res)=>{
 try{
  const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);
  const paths=['settings/agent','lab/contacts','lab/conversations','lab/campaigns','lab/knowledge','lab/rules'];
  const documents=await db.runTransaction(async tx=>{const snaps=await tx.getAll(...paths.map(p=>db.doc(p)));return Object.fromEntries(snaps.map((snap,i)=>[paths[i],snap.exists?snap.data():null]));},{readOnly:true});
  res.set('Content-Disposition','attachment; filename="isamig-backup.json"');
  res.json({format:'isamig-lab-backup',version:1,createdAt:new Date().toISOString(),documents});
 }catch{return res.sendStatus(503)}
});
app.post('/api/connect',(_,res)=>res.status(409).json({error:'Integração experimental desativada'}));
app.post('/api/simulate',async(req,res)=>{
 const message=req.body?.message;
 if(typeof message!=='string'||!message.trim()||message.length>2000)return res.status(400).json({error:'Mensagem inválida'});
 const stage=req.body?.stage||'Atendimento inicial';
 if(!['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'].includes(stage))return res.status(400).json({error:'Etapa inválida'});

 let config={},configurationSource='defaults';
 try{
  const {firestore}=await import('./lib/firestore.js');
  const db=firestore();
  if(db){
   const [agent,rules,knowledge]=await db.getAll(db.collection('settings').doc('agent'),db.collection('lab').doc('rules'),db.collection('lab').doc('knowledge'));
   config={enabled:agent.data()?.enabled,rules:rules.data()?.items,knowledge:knowledge.data()?.items};
   configurationSource='firestore';
  }else if(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)return res.status(503).json({error:'Configuração indisponível'});
 }catch{return res.status(503).json({error:'Configuração indisponível'});}
 res.json(simulate(message,stage,config,configurationSource));
});
app.use(express.static('public',{setHeaders(res){res.set('Cache-Control','no-cache')}}));
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 res.status(err.status===413?413:err.status===400?400:500).json({error:'Não foi possível processar a solicitação'});
});
app.listen(Number(process.env.PORT||3000),process.env.HOST||(process.env.RENDER==='true'?'0.0.0.0':'127.0.0.1'));
