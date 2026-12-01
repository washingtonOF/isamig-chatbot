import { validateConversationState } from './lib/conversation-context.js';
import { MAX_MESSAGE_LENGTH, inspectMessage } from './lib/message-guard.js';
import {previewRestore} from './lib/restore-transaction.js';
import {inspectBackup} from './lib/backup-validation.js';
import {validateContacts,validateThreads,validateCampaigns,validateLibrary,validateMailings,preservesOptOuts} from './lib/storage-validation.js';
import express from 'express';
import { excelLimit, parseExcel } from './lib/excel-import.js';
import { providerStatus, validateAgent } from './lib/agent-config.js';
import { hybridSimulate, validateHistory, serviceModes, testGemini } from './lib/hybrid-agent.js';
import { usageLedger } from './lib/agent-usage.js';
import * as whatsapp from './whatsapp.js';
import {timingSafeEqual,createHmac,randomBytes,createHash} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const app=express();
const token=process.env.ADMIN_TOKEN;
if(!token||token.length<32)throw new Error('ADMIN_TOKEN must contain at least 32 characters');
app.disable('x-powered-by');
// Render terminates TLS and forwards one trusted proxy hop; use the client IP for per-IP auth throttling.
app.set('trust proxy', process.env.RENDER === 'true' ? 1 : false);
const publicRoot=fileURLToPath(new URL('./public/',import.meta.url));
const dashboard=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
const scriptHashes=[...dashboard.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
 .map(([,script])=>"'sha256-"+createHash('sha256').update(script.replace(/\r\n?/g,'\n')).digest('base64')+"'");
const csp="default-src 'none'; script-src 'self' "+scriptHashes.join(' ')+
 "; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://grupoisamig.com.br; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

app.use((req,res,next)=>{
 res.set('Content-Security-Policy',csp);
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
let nextAuthSweep=0;
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store');
 if(session(req))return next();
 const now=Date.now(),key=req.ip||'unknown';
 if(now>=nextAuthSweep){
  for(const [ip,v] of authFailures)if(v.until<=now)authFailures.delete(ip);
  nextAuthSweep=now+60000;
 }
 let entry=authFailures.get(key);
 if(entry?.until<=now){authFailures.delete(key);entry=undefined;}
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
app.use('/api',(req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&['cross-site','same-site'].includes(req.get('sec-fetch-site')))return res.sendStatus(403);next()});
app.post('/api/storage/backup/inspect',express.json({limit:'8mb'}),(req,res)=>{const result=inspectBackup(req.body);if(!result)return res.status(400).json({error:'Backup incompatível'});res.json(result)});
app.post('/api/storage/backup/preview',express.json({limit:'8mb'}),async(req,res)=>{
 if(!inspectBackup(req.body))return res.status(400).json({error:'Backup incompatível'});
 try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);res.json(await previewRestore(db,req.body))}
 catch(e){if(e.message==='INVALID_BACKUP')return res.status(400).json({error:'Nenhum documento para restaurar'});return res.sendStatus(503)}
});
let importingExcel = false;
app.post('/api/import/excel', express.raw({ type: 'application/octet-stream', limit: excelLimit, inflate: false }), async (req, res) => {
 if (!Buffer.isBuffer(req.body)) return res.sendStatus(415);
 if (importingExcel) return res.status(429).json({ error: 'Aguarde a importação em andamento.' });
 importingExcel = true;
 try {
  res.json(await parseExcel(req.body));
 } catch (error) {
  const message = error.message;
  res.status(400).json({ error: /^(Colunas obrigatórias|Limite de|Arquivo Excel|Não foi possível ler)/.test(message)
   ? message : 'Não foi possível ler o arquivo Excel.' });
 } finally {
  importingExcel = false;
 }
});
app.put('/api/storage/campaigns', express.json({ limit: '768kb', inflate: false }));
app.use('/api',express.json({limit:'128kb'}));
app.post('/api/session',(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const supplied=Buffer.from(req.get('authorization')||'');const expected=Buffer.from('Bearer '+token);if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);const remember=req.body?.remember===true,ttl=remember?2592000000:43200000,id=randomBytes(24).toString('hex'),expiry=Date.now()+ttl,sig=createHmac('sha256',token).update(id+'.'+expiry).digest('hex');res.cookie('isamig_session',id+'.'+expiry+'.'+sig,{httpOnly:true,secure:process.env.RENDER==='true',sameSite:'strict',path:'/',...(remember?{maxAge:ttl}:{})});res.json({ok:true})});
app.post('/api/logout',(req,res)=>{const s=session(req);if(s)revoked.set(s.id,s.expiry);for(const [id,expiry] of revoked)if(expiry<Date.now())revoked.delete(id);res.clearCookie('isamig_session',{path:'/',httpOnly:true,sameSite:'strict',secure:process.env.RENDER==='true'});res.json({ok:true})});
app.get('/api/status',(req,res)=>res.json({state:'disconnected',mode:'simulation',provider:'meta-cloud-planned',sessionExpiresAt:session(req)?.expiry??null}));
app.get('/api/storage/status',async(req,res)=>{try{const {checkFirestore}=await import('./lib/firestore.js');res.json(await checkFirestore())}catch(err){const code=String(err?.code||'');const message=String(err?.message||'');const reason=message.includes('project mismatch')?'PROJECT_MISMATCH':err instanceof SyntaxError?'INVALID_JSON':code==='5'||code==='NOT_FOUND'?'DATABASE_NOT_FOUND':code==='7'||code==='PERMISSION_DENIED'?'PERMISSION_DENIED':code==='16'||code==='UNAUTHENTICATED'||message.includes('invalid_grant')?'INVALID_CREDENTIAL': 'CONNECTION_ERROR';res.status(503).json({configured:Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),reachable:false,reason})}});
app.get('/api/storage/agent', async (req, res) => {
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  if (!db) return res.sendStatus(503);
  const snapshot = await db.doc('settings/agent').get();
  res.json({ agent: validateAgent(snapshot.data()) });
 } catch { res.sendStatus(503); }
});
app.put('/api/storage/agent', async (req, res) => {
 const agent = validateAgent(req.body);
 if (!agent) return res.sendStatus(400);
 const secrets = [token, process.env.GEMINI_API_KEY, process.env.FIREBASE_SERVICE_ACCOUNT_JSON].filter(Boolean);
 if ([agent.name, agent.personality, agent.instructions].some(text => secrets.some(secret => text.includes(secret)))) return res.sendStatus(400);
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  if (!db) return res.sendStatus(503);
  await db.doc('settings/agent').set({ ...agent, updatedAt: new Date().toISOString() });
  res.json({ ok: true });
 } catch { res.sendStatus(503); }
});
app.get('/api/ai/usage', async (req, res) => {
 const status = providerStatus();
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  const usage = db ? await usageLedger(db).read() : null;
  res.json({ ...status, usage, estimatedCostUsd: status.available ? 0 : null });
 } catch {
  res.status(503).json({ ...status, usage: null, estimatedCostUsd: null });
 }
});
app.get('/api/storage/contacts', async (req, res) => {
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  if (!db) return res.sendStatus(503);
  const snap = await db.collection('lab').doc('contacts').get();
  const data = snap.data();
  res.json({ contacts: data?.contacts ?? [], mailings: data?.mailings ?? [], revision: data?.revision ?? 0 });
 } catch {
  res.sendStatus(503);
 }
});
app.put('/api/storage/contacts', async (req, res) => {
 const { contacts, mailings, revision } = req.body || {};
 const clean = validateContacts(contacts, revision);
 const lists = clean && mailings !== undefined ? validateMailings(mailings, clean) : undefined;
 if (clean === null || lists === null || revision >= Number.MAX_SAFE_INTEGER) return res.sendStatus(400);
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  if (!db) return res.sendStatus(503);
  const ref = db.collection('lab').doc('contacts');
  const result = await db.runTransaction(async tx => {
   const data = (await tx.get(ref)).data();
   const current = data?.revision ?? 0;
   if (current !== revision || !preservesOptOuts(data?.contacts ?? [], clean)) return null;
   const ids = new Set(clean.map(contact => contact.id));
   const retained = lists ?? data?.mailings?.map(mailing => ({
    ...mailing, contactIds: mailing.contactIds.filter(id => ids.has(id)),
   })) ?? [];
   tx.set(ref, { contacts: clean, mailings: retained, revision: current + 1, updatedAt: new Date().toISOString() });
   return current + 1;
  });
  if (result === null) return res.sendStatus(409);
  res.json({ revision: result });
 } catch {
  res.sendStatus(503);
 }
});
app.get('/api/storage/conversations',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('conversations').get();res.json(snap.exists?{threads:snap.data().threads,revision:snap.data().revision}:{threads:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/conversations',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {threads,revision}=req.body||{};const clean=validateThreads(threads,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('conversations');const result=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;const optedOut=new Set(clean.filter(thread=>thread.optOut).map(thread=>String(thread.id)));if(current!==revision||snap.data()?.threads?.some(thread=>thread.optOut&&!optedOut.has(String(thread.id))))return null;tx.set(ref,{threads:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(result===null)return res.sendStatus(409);res.json({revision:result})}catch{res.sendStatus(503)}});
app.get('/api/storage/campaigns',async(req,res)=>{try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc('campaigns').get();res.json(snap.exists?{campaigns:snap.data().campaigns,revision:snap.data().revision}:{campaigns:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/campaigns',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const {campaigns,revision}=req.body||{};const clean=validateCampaigns(campaigns,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc('campaigns');const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{campaigns:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
app.get('/api/storage/library/:kind',async(req,res)=>{const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const snap=await db.collection('lab').doc(kind).get();res.json(snap.exists?{items:snap.data().items,revision:snap.data().revision}:{items:null,revision:0})}catch{res.sendStatus(503)}});
app.put('/api/storage/library/:kind',async(req,res)=>{if(req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);const kind=req.params.kind;if(!['knowledge','rules'].includes(kind))return res.sendStatus(404);const {items,revision}=req.body||{};const clean=validateLibrary(items,revision);if(clean===null)return res.sendStatus(400);try{const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);const ref=db.collection('lab').doc(kind);const next=await db.runTransaction(async tx=>{const snap=await tx.get(ref);const current=snap.exists?snap.data().revision:0;if(current!==revision)return null;tx.set(ref,{items:clean,revision:current+1,updatedAt:new Date().toISOString()});return current+1});if(next===null)return res.sendStatus(409);res.json({revision:next})}catch{res.sendStatus(503)}});
app.get('/api/storage/backup',async(req,res)=>{
 try{
  const {firestore}=await import('./lib/firestore.js');const db=firestore();if(!db)return res.sendStatus(503);
  const paths=['settings/agent','lab/contacts','lab/conversations','lab/campaigns','lab/knowledge','lab/rules'];
  const documents=await db.runTransaction(async tx=>{const snaps=await tx.getAll(...paths.map(p=>db.doc(p)));return Object.fromEntries(snaps.map((snap,i)=>[paths[i],snap.exists?(i===0?validateAgent(snap.data()):snap.data()):null]));},{readOnly:true});
  res.set('Content-Disposition','attachment; filename="isamig-backup.json"');
  res.json({format:'isamig-lab-backup',version:1,createdAt:new Date().toISOString(),documents});
 }catch{return res.sendStatus(503)}
});
app.get('/api/whatsapp/status', (_, res) => res.json(whatsapp.status()));
app.get('/api/whatsapp/messages', (_, res) => res.json({ messages: whatsapp.listMessages() }));
app.post('/api/whatsapp/connect', async (_, res) => {
 try { res.json(await whatsapp.start()); }
 catch { res.status(503).json({ error: 'Não foi possível iniciar o WhatsApp. Verifique as dependências e os logs do servidor.' }); }
});
app.post('/api/whatsapp/disconnect', async (_, res) => {
 try { res.json(await whatsapp.stop()); }
 catch { res.status(503).json({ error: 'Não foi possível encerrar a conexão WhatsApp.' }); }
});
app.post('/api/whatsapp/send', async (req, res) => {
 const { phone, message } = req.body || {};
 if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Mensagem inválida.' });
 if (message.length > MAX_MESSAGE_LENGTH) return res.status(413).json({ error: 'A mensagem ultrapassa o limite de 200 caracteres.' });
 const inspection = inspectMessage(message);
 if (!inspection.allowed) {
  console.warn(JSON.stringify({ event: 'whatsapp_outbound_blocked', reason: inspection.reason, length: message.length, at: new Date().toISOString() }));
  return res.status(400).json({ error: 'Mensagem bloqueada pelo filtro de segurança.' });
 }
 try {
  await whatsapp.sendMessage(phone, message);
  res.json({ ok: true });
 } catch (error) {
  res.status(400).json({ error: error.message === 'WhatsApp não está conectado.' ||
   error.message === 'Informe um telefone com DDI e DDD, somente números.' ||
   error.message === 'Mensagem bloqueada pelo filtro de segurança.' ||
   error.message === 'A mensagem deve ter entre 1 e 200 caracteres.'
   ? error.message : 'Não foi possível enviar a mensagem.' });
 }
});
app.post('/api/connect', async (_, res) => {
 try { res.json(await whatsapp.start()); }
 catch { res.status(503).json({ error: 'Não foi possível iniciar a conexão WhatsApp.' }); }
});
async function loadAgentContext() {
 try {
  const { firestore } = await import('./lib/firestore.js');
  const db = firestore();
  if (!db) return { config: {}, configurationSource: 'defaults' };
  const [agent, rules, knowledge] = await db.getAll(db.doc('settings/agent'), db.doc('lab/rules'), db.doc('lab/knowledge'));
  const profile = validateAgent(agent.data());
  return {
   config: { ...profile, profileIssue: profile ? undefined : agent.exists ? 'profile_invalid' : 'profile_missing',
    rules: rules.data()?.items, knowledge: knowledge.data()?.items },
   configurationSource: 'firestore', ledger: usageLedger(db),
  };
 } catch {
  return { config: {}, configurationSource: 'unavailable' };
 }
}
app.post('/api/ai/test', async (req, res) => {
 res.json(await testGemini(await loadAgentContext()));
});
const simulationAttempts = new Map();
const simulationWindow = 60 * 1000;
const simulationMaxAttempts = 20;
let nextSimulationSweep = 0;
function allowSimulation(req, res) {
 const now = Date.now(), key = req.ip || 'unknown';
 if (now >= nextSimulationSweep) {
  for (const [ip, entry] of simulationAttempts) if (entry.until <= now) simulationAttempts.delete(ip);
  nextSimulationSweep = now + 60000;
 }
 let entry = simulationAttempts.get(key);
 if (entry?.until <= now) { simulationAttempts.delete(key); entry = undefined; }
 if (!entry) {
  if (simulationAttempts.size >= 10000) return false;
  entry = { count: 0, until: now + simulationWindow };
  simulationAttempts.set(key, entry);
 }
 if (entry.count >= simulationMaxAttempts) {
  res.set('Retry-After', String(Math.max(1, Math.ceil((entry.until - now) / 1000))));
  return false;
 }
 entry.count++;
 return true;
}
app.post('/api/simulate', async (req, res) => {
 const { message, stage = 'Atendimento inicial', draft } = req.body ?? {};
 const mode = req.body?.localOnly === true ? 'local' : req.body?.mode ?? 'hybrid';
 if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Mensagem inválida' });
 if (message.length > MAX_MESSAGE_LENGTH) return res.status(413).json({ error: 'A mensagem ultrapassa o limite de 200 caracteres.' });
 const inspection = inspectMessage(message);
 if (!inspection.allowed) {
  console.warn(JSON.stringify({ event: 'message_blocked', reason: inspection.reason, length: message.length, ip: req.ip || 'unknown', at: new Date().toISOString() }));
  return res.status(400).json({ error: 'Mensagem bloqueada por segurança. Remova códigos, comandos ou dados de autenticação e tente novamente.' });
 }
 if (!allowSimulation(req, res)) {
  res.set('Retry-After', '60');
  return res.status(429).json({ error: 'Limite de mensagens atingido. Aguarde um minuto e tente novamente.' });
 }
 if (!['Atendimento inicial', 'Consulta', 'Proposta', 'Fechamento', 'Fechado'].includes(stage)) return res.status(400).json({ error: 'Etapa inválida' });
 if (!serviceModes.includes(mode)) return res.status(400).json({ error: 'Modo de atendimento inválido' });
 const history = validateHistory(req.body?.history);
 if (!history) return res.status(400).json({ error: 'Histórico inválido' });
 const conversationState = validateConversationState(req.body?.conversationState);
 if (!conversationState) return res.status(400).json({ error: 'Resumo da conversa inválido' });
 const context = await loadAgentContext();
 if (context.configurationSource !== 'firestore' && draft) {
  context.config = { ...validateAgent(draft.agent), rules: validateLibrary(draft.rules, 0),
   knowledge: validateLibrary(draft.knowledge, 0), aiEnabled: false };
 }
 res.json(await hybridSimulate({ ...context, message, stage, history, mode, conversationState }));
});
app.use(express.static(publicRoot,{setHeaders(res){res.set('Cache-Control','no-cache')}}));
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 res.status([400,413,415].includes(err.status)?err.status:500).json({error:'Não foi possível processar a solicitação'});
});
app.listen(Number(process.env.PORT||3000),process.env.HOST||(process.env.RENDER==='true'?'0.0.0.0':'127.0.0.1'));
