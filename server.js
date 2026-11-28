import express from 'express';
import {timingSafeEqual} from 'node:crypto';
import {start,status} from './whatsapp.js';
const app=express();
const token=process.env.ADMIN_TOKEN;
if(!token||token.length<32)throw new Error('ADMIN_TOKEN must contain at least 32 characters');
app.disable('x-powered-by');
app.get('/health',(_,res)=>res.json({ok:true}));
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store');
 const supplied=Buffer.from(req.get('authorization')||'');
 const expected=Buffer.from('Bearer '+token);
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);
 next();
});
app.get('/api/status',(_,res)=>res.json(status()));
app.post('/api/connect',async(_,res)=>{try{await start();res.json(status());}catch{res.status(500).json({error:'Falha na conexão experimental'});}});
app.use(express.static('public'));
app.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1');
