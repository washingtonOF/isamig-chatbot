import {classify} from './commercial-flow.js';
import {respond} from './response-engine.js';
export function simulate(message,stage,config={},configurationSource='defaults'){
 const flow=classify(message,stage);
 const response=respond(message,config);
 const handoff=flow.handoff||response.handoff;
 return {...response,...flow,configurationSource,handoff,source:handoff?'handoff':response.source,stage:flow.optOut||config.enabled===false?stage:flow.stage,reply:flow.optOut?'Solicitação de descadastro registrada na simulação.':handoff?'Atendimento encaminhado para revisão humana.':response.reply};
}
