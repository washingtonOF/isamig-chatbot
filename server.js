import express from 'express';
import {timingSafeEqual} from 'node:crypto';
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
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store');
 const supplied=Buffer.from(req.get('authorization')||'');
 const expected=Buffer.from('Bearer '+token);
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);
 next();
});
app.use('/api',express.json({limit:'8kb'}));
app.get('/api/status',(_,res)=>res.json({state:'disconnected',mode:'simulation',provider:'meta-cloud-planned'}));
app.post('/api/connect',(_,res)=>res.status(409).json({error:'Integração experimental desativada'}));
app.post('/api/simulate',(req,res)=>{
 const message=req.body?.message;
 if(typeof message!=='string'||!message.trim()||message.length>2000)return res.status(400).json({error:'Mensagem inválida'});
 const t=message.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const handoff=/\b(atendente|humano|parar|cancelar)\b/.test(t);
 const reply=handoff?'Atendimento automático encerrado nesta simulação. Solicitação de atendimento humano.':'Olá! Sou o assistente virtual IsaMig. Como posso ajudar?';
 res.json({reply,handoff,simulation:true});
});
app.use(express.static('public',{setHeaders(res){res.set('Cache-Control','no-cache')}}));
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 res.status(err.status===413?413:err.status===400?400:500).json({error:'Não foi possível processar a solicitação'});
});
app.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1');
