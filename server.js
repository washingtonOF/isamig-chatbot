import express from 'express';
import {classify} from './lib/commercial-flow.js';
import {respond} from './lib/response-engine.js';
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
function session(req){const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('isamig_session='))?.slice(15)||'';const [id,expiry,sig]=raw.split('.');if(!id||!expiry||!sig||Number(expiry)<=Date.now()||revoked.has(id))return null;const expected=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');return sig.length===expected.length&&timingSafeEqual(Buffer.from(sig),Buffer.from(expected))?{id,expiry:Number(expiry)}:null}
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store');
 const supplied=Buffer.from(req.get('authorization')||'');
 const expected=Buffer.from('Bearer '+token);
 if(!session(req)&&(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)))return res.sendStatus(401);
 next();
});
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
app.put('/api/storage/conversations',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {threads,revision}=req.body||{};if(!Array.isArray(threads)||threads.length<1||threads.length>100||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);const ids=new Set(),clean=[];for(const t of threads){if(!t||!(typeof t.id==='string'||Number.isSafeInteger(t.id))||String(t.id).length>150||ids.has(String(t.id))||typeof t.name!=='string'||!t.name.trim()||t.name.length>120||!['Automático','Humano','Encerrado'].includes(t.mode)||!['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'].includes(t.stage)||!Array.isArray(t.messages)||t.messages.length>100)return res.sendStatus(400);ids.add(String(t.id));const messages=[];for(const m of t.messages){if(!m||typeof m.sent!=='boolean'||typeof m.text!=='string'||m.text.length>2000)return res.sendStatus(400);messages.push({sent:m.sent,text:m.text,...(typeof m.campaignKey==='string'&&m.campaignKey.length<=500?{campaignKey:m.campaignKey}:{})})}clean.push({id:t.id,name:t.name,mode:t.mode,stage:t.stage,optOut:t.optOut===true,messages})}try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('conversations');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{threads:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.post('/api/connect',(_,res)=>res.status(409).json({error:'Integração experimental desativada'}));
app.post('/api/simulate',(req,res)=>{
 const message=req.body?.message;
 if(typeof message!=='string'||!message.trim()||message.length>2000)return res.status(400).json({error:'Mensagem inválida'});
 const stage=req.body?.stage||'Atendimento inicial';
 if(!['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'].includes(stage))return res.status(400).json({error:'Etapa inválida'});
 const flow=classify(message,stage);
 const response=respond(message);
 res.json({...response,...flow,handoff:flow.handoff||response.handoff,reply:flow.optOut?'Solicitação de descadastro registrada na simulação.':flow.handoff?'Atendimento encaminhado para revisão humana.':response.reply});
});
app.use(express.static('public',{setHeaders(res){res.set('Cache-Control','no-cache')}}));
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 res.status(err.status===413?413:err.status===400?400:500).json({error:'Não foi possível processar a solicitação'});
});
app.listen(Number(process.env.PORT||3000),process.env.HOST||(process.env.RENDER==='true'?'0.0.0.0':'127.0.0.1'));
