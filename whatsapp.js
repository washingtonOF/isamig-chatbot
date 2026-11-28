import makeWASocket, {useMultiFileAuthState, DisconnectReason} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import {mkdir} from 'node:fs/promises';
let socket, starting=false, state='disconnected', qr=null;
export function status(){return {state,qr,experimental:true};}
export async function start(){
 if(socket||starting)return;
 starting=true;state='connecting';
 try{
  await mkdir('sessions',{recursive:true,mode:0o700});
  const {state:auth,saveCreds}=await useMultiFileAuthState('sessions');
  const current=makeWASocket({auth,markOnlineOnConnect:false,syncFullHistory:false});
  socket=current;
  current.ev.on('creds.update',saveCreds);
  current.ev.on('connection.update',async update=>{
   if(socket!==current)return;
   if(update.qr){state='pairing';try{const image=await QRCode.toDataURL(update.qr);if(socket===current&&state==='pairing')qr=image;}catch{qr=null;}}
   if(update.connection==='open'){state='connected';qr=null;}
   if(update.connection==='close'){state='disconnected';qr=null;socket=undefined;}
  });
 }catch(e){state='error';socket=undefined;throw e;}finally{starting=false;}
}
