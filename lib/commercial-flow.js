import { conversationalText, requestsHuman, socialIntent } from './conversation-context.js';

// Deterministic simulation only. Never confirms a sale or sends external messages.
export function classify(message, stage='Atendimento inicial'){
 if(typeof message!=='string'||!message.trim()||message.length>2000)throw new TypeError('Mensagem inválida');
 const t=conversationalText(message);
 const result=(intent,nextStage=stage,handoff=false,optOut=false)=>({intent,stage:nextStage,handoff,optOut});
 if(/\b(descadastrar|remover meu numero|nao quero receber|pare de enviar|nao me mande|cancelar mensagens|nao (?:me )?mand[ae] mais|nao (?:me )?envi[ae] mais|parem de mandar)\b/.test(t))return result('descadastro',stage,true,true);
 if(/\b(nao tenho interesse|nao quero contratar|sem interesse)\b/.test(t))return result('sem interesse',stage,true);
 if(requestsHuman(t))return result('atendimento humano',stage,true);
 if(stage==='Fechado')return result('revisao',stage,true);
 const social=socialIntent(t);
 if(social)return result(social);
 if(/\b(quero contratar|aceito a proposta|quero fechar)\b/.test(t))return result('contratacao','Fechamento',true);
 if(/\b(valor|quanto|condicoes|parcelas|taxa|simulacao)\b/.test(t))return result('consulta',stage==='Atendimento inicial'?'Consulta':stage);
 return result('qualificacao');
}
