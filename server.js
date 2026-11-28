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
app.use('/api',express.json({limit:'8kb'}));
app.post('/api/session',(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const supplied=Buffer.from(req.get('authorization')||'');const expected=Buffer.from('Bearer '+token);if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);const remember=req.body?.remember===true,ttl=remember?2592000000:43200000,id=randomBytes(24).toString('hex'),expiry=Date.now()+ttl,sig=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');res.cookie('isamig_session',id+'.'+expiry+'.'+sig,{httpOnly:true,secure:process.env.RENDER==='true',sameSite:'strict',path:'/',...(remember?{maxAge:ttl}:{})});res.json({ok:true})});
app.post('/api/logout',(req,res)=>{const s=session(req);if(s)revoked.set(s.id,s.expiry);for(const [id,expiry] of revoked)if(expiry<Date.now())revoked.delete(id);res.clearCookie('isamig_session',{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.RENDER==='true'});res.json({ok:true})});
app.get('/api/status',(req,res)=>res.json({state:'disconnected',mode:'simulation',provider:'meta-cloud-planned',sessionExpiresAt:session(req)?.expiry??null}));
app.get('/api/storage/status',async(req,res)=>{try{const {checkFirestore}=await import('./lib/firestore.js');res.json(await checkFirestore())}catch(err){const code=String(err?.code||'');const message=String(err?.message||'');const reason=message.includes('project mismatch')?'PROJECT_MISMATCH':err instanceof SyntaxError?'INVALID_JSON':code==='5'||code==='NOT_FOUND'?'DATABASE_NOT_FOUND':code==='7'||code==='PERMISSION_DENIED'?'PERMISSION_DENIED':code==='16'||code==='UNAUTHENTICATED'||message.includes('invalid_grant')?'INVALID_CREDENTIAL': 'CONNECTION_ERROR';res.status(503).json({configured:Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),reachable:false,reason})}});
app.get('/api/storage/agent',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('settings').doc('agent').get();res.json({agent:snap.exists?snap.data():null})}catch{res.sendStatus(503)}});
app.put('/api/storage/agent',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {name,instructions,enabled}=req.body||{};if(typeof name!=='string'||!name.trim()||name.length>120||typeof instructions!=='string'||instructions.length>4000||typeof enabled!=='boolean')return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);await db.collection('settings').doc('agent').set({name:name.trim(),instructions,enabled,updatedAt:new Date().toISOString()});res.json({ok:true})}catch{res.sendStatus(503)}});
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
