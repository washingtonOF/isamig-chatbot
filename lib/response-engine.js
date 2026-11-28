import { requestsHuman } from './conversation-context.js';

// Pure response engine; no external provider or real message delivery.
export function respond(message, config = {}) {
 if(typeof message !== 'string' || !message.trim() || message.length > 2000) throw new TypeError('Mensagem inválida');
 const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const t = normalize(message);
 const handoff = config.enabled === false || requestsHuman(t) || /^(?:parar|cancelar)[!. ]*$/.test(t);
 if(handoff) return {reply:'Solicitação de atendimento humano.',handoff:true,simulation:true,source:'handoff'};
 for(const [source,entries] of [['rule',config.rules],['knowledge',config.knowledge]]) {
  if(!Array.isArray(entries)) continue;
  const match=entries.find(e=>typeof e?.a==='string' && typeof e?.b==='string' && normalize(e.a).length>=3 && t.includes(normalize(e.a)));
  if(match) return {reply:match.b,handoff:false,simulation:true,source};
 }
 return {reply:'Olá! Sou o assistente virtual IsaMig. Como posso ajudar?',handoff:false,simulation:true,source:'fallback'};
}
