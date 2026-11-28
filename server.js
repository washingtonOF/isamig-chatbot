import {previewRestore} from './lib/restore-transaction.js';
import {inspectBackup} from './lib/backup-validation.js';
import {validateContacts,validateThreads,validateCampaigns,validateLibrary} from './lib/storage-validation.js';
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
app.post('/api/storage/backup/inspect',express.json({limit:'8mb'}),(req,res)=>{const result=inspectBackup(req.body);if(!result)return res.status(400).json({error:'Backup incompatível'});res.json(result)});
app.post('/api/storage/backup/preview',express.json({limit:'8mb'}),async(req,res)=>{
 if(!inspectBackup(req.body))return res.status(400).json({error:'Backup incompatível'});
 try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);res.json(await previewRestore(db,req.body))}
 catch(e){if(e.message==='INVALID_BACKUP')return res.status(400).json({error:'Nenhum documento para restaurar'});return res.sendStatus(503)}
});
app.use('/api',express.json({limit:'128kb'}));
app.post('/api/session',(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const supplied=Buffer.from(req.get('authorization')||'');const expected=Buffer.from('Bearer '+token);if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);const remember=req.body?.remember===true,ttl=remember?2592000000:43200000,id=randomBytes(24).toString('hex'),expiry=Date.now()+ttl,sig=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');res.cookie('isamig_session',id+'.'+expiry+'.'+sig,{httpOnly:true,secure:process.env.RENDER==='true',sameSite:'strict',path:'/',...(remember?{maxAge:ttl}:{})});res.json({ok:true})});
app.post('/api/logout',(req,res)=>{const s=session(req);if(s)revoked.set(s.id,s.expiry);for(const [id,expiry] of revoked)if(expiry<Date.now())revoked.delete(id);res.clearCookie('isamig_session',{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.RENDER==='true'});res.json({ok:true})});
app.get('/api/status',(req,res)=>res.json({state:'disconnected',mode:'simulation',provider:'meta-cloud-planned',sessionExpiresAt:session(req)?.expiry??null}));
app.get('/api/storage/status',async(req,res)=>{try{const {checkFirestore}=await import('./lib/firestore.js');res.json(await checkFirestore())}catch(err){const code=String(err?.code||'');const message=String(err?.message||'');const reason=message.includes('project mismatch')?'PROJECT_MISMATCH':err instanceof SyntaxError?'INVALID_JSON':code==='5'||code==='NOT_FOUND'?'DATABASE_NOT_FOUND':code==='7'||code==='PERMISSION_DENIED'?'PERMISSION_DENIED':code==='16'||code==='UNAUTHENTICATED'||message.includes('invalid_grant')?'INVALID_CREDENTIAL': 'CONNECTION_ERROR';res.status(503).json({configured:Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),reachable:false,reason})}});
app.get('/api/storage/agent',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('settings').doc('agent').get();res.json({agent:snap.exists?snap.data():null})}catch{res.sendStatus(503)}});
app.put('/api/storage/agent',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {name,instructions,enabled}=req.body||{};if(typeof name!=='string'||!name.trim()||name.length>120||typeof instructions!=='string'||instructions.length>4000||typeof enabled!=='boolean')return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);await db.collection('settings').doc('agent').set({name:name.trim(),instructions,enabled,updatedAt:new Date().toISOString()});res.json({ok:true})}catch{res.sendStatus(503)}});
app.get('/api/storage/contacts',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('contacts').get();res.json({contacts:snap.exists?snap.data().contacts:[],revision:snap.exists?snap.data().revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/contacts',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {contacts,revision}=req.body||{};const clean=validateContacts(contacts,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('contacts');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{contacts:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.get('/api/storage/conversations',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('conversations').get();res.json(snap.exists?{threads:snap.data().threads,revision:snap.data().revision}:{threads:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/conversations',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {threads,revision}=req.body||{};const clean=validateThreads(threads,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('conversations');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{threads:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.get('/api/storage/campaigns',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('campaigns').get();res.json(snap.exists?{campaigns:snap.data().campaigns,revision:snap.data().revision}:{campaigns:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/campaigns',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {campaigns,revision}=req.body||{};const clean=validateCampaigns(campaigns,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('campaigns');const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{campaigns:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
app.get('/api/storage/library/:kind',async(req,res)=>{const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc(kind).get();res.json(snap.exists?{items:snap.data().items,revision:snap.data().revision}:{items:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/library/:kind',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);const {items,revision}=req.body||{};const clean=validateLibrary(items,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc(kind);const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{items:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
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
