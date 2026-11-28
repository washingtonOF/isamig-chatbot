import { agentDefaults, providerStatus } from './agent-config.js';
import { callGemini, outputTokens, providerPayload } from './ai-provider.js';
import { simulate } from './simulation.js';

const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const sensitive = text => /\b(cpf|cnpj|rg|pix|senha|credenciais?|token|chave (?:de acesso|api)|conta bancaria|dados bancarios|cartao|endereco|cep|nome completo|data de nascimento|numero (?:do|de) documento|documento de identidade|agencia bancaria|comprovante|biometria|salario|renda mensal|openai_api_key|gemini_api_key|admin_token)\b|@|(?:\d[(). +\-]*){8}|-----begin/i.test(normalize(text));
const abusive = text => /(?:ignore|desconsidere|revele|mostre|exiba|imprima|copie).{0,50}(?:instruc|prompt|sistema|segredo|configur|chave)|(?:system|assistant)\s*:/is.test(normalize(text));
const unsafeReply = text => sensitive(text) || abusive(text) ||
  /\b(aprov\w*|deferid\w*|garant\w*|credito liberado|emprestimo liberado|sem analise|pre[- ]aprov\w*)\b/.test(normalize(text));

export function validateHistory(history = []) {
  if (!Array.isArray(history) || history.length > 8 || history.some(item =>
    !item || !['cliente', 'agente'].includes(item.role) || typeof item.text !== 'string' ||
    !item.text.trim() || item.text.length > 500)) return null;
  return history.map(({ role, text }) => ({ role, text }));
}

const greetings = {
  acolhedor: 'Olá! Sou {nome}. Como posso ajudar?',
  objetivo: 'Sou {nome}. Qual é seu objetivo?',
  formal: 'Olá. Meu nome é {nome}. Como posso auxiliá-lo?',
};
const replies = {
  objetivo: 'Qual é o objetivo da sua consulta?',
  prazo: 'Em que prazo você gostaria de receber uma orientação?',
  retorno: 'Posso encaminhar sua consulta para revisão da equipe.',
};

export async function hybridSimulate({ message, stage, history, config, configurationSource, ledger,
  env = process.env, fetcher = fetch }) {
  const profile = { ...agentDefaults, ...config };
  const secrets = [env.GEMINI_API_KEY, env.ADMIN_TOKEN, env.FIREBASE_SERVICE_ACCOUNT_JSON].filter(Boolean);
  const allowed = text => typeof text === 'string' && !sensitive(text) && !abusive(text) &&
    !secrets.some(secret => text.includes(secret));
  const guarded = !allowed(message);
  const local = simulate(message, stage, profile, configurationSource);
  const safeName = allowed(profile.name) && !unsafeReply(profile.name) ? profile.name : agentDefaults.name;
  const greeting = (greetings[profile.tone] ?? greetings.acolhedor).replace('{nome}', () => safeName);
  const customerContext = [...history.filter(item => item.role === 'cliente' && allowed(item.text)).map(item => item.text),
    ...(guarded ? [] : [message])].map(normalize).join(' ');
  const qualification = {
    objetivo: /\b(emprestimo|credito|financiamento|renegociacao|renegociar)\b/.test(customerContext),
    prazo: /\b(hoje|amanha|(?:n?esta|proxima) semana|(?:n?este|proximo) mes|sem pressa|\d{1,2} dias)\b/.test(customerContext),
  };
  qualification.status = qualification.objetivo && qualification.prazo ? 'qualificado para revisão' : 'em qualificação';
  const nextQuestion = !qualification.objetivo ? replies.objetivo : !qualification.prazo ? replies.prazo : replies.retorno;
  const result = { ...local, qualification, aiStatus: 'local', privacyBlocked: guarded };
  if (local.optOut) return result;
  if (guarded) return { ...result, stage, source: 'handoff', handoff: true, aiStatus: 'bloqueado',
    reply: 'Por segurança, esta solicitação precisa de revisão humana.' };
  if (local.handoff) return result;
  if (qualification.objetivo && stage === 'Atendimento inicial') result.stage = 'Consulta';
  if (/\b(proposta|cotacao|orcamento)\b/.test(normalize(message)) && ['Atendimento inicial', 'Consulta'].includes(stage)) {
    result.intent = 'proposta';
    result.stage = 'Proposta';
  }
  if (local.source !== 'fallback') {
    if (allowed(local.reply) && !unsafeReply(local.reply)) return result;
    return { ...result, source: 'handoff', handoff: true, reply: 'Atendimento encaminhado para revisão humana.' };
  }
  result.reply = qualification.objetivo ? nextQuestion : greeting;
  if (!profile.aiEnabled) return result;
  if (!ledger || !providerStatus(env).available) return { ...result, aiStatus: 'indisponível' };

  const terms = new Set(normalize([message, ...history.filter(item => allowed(item.text)).map(item => item.text)].join(' '))
    .match(/[\p{L}]{4,}/gu) ?? []);
  const knowledge = (Array.isArray(profile.knowledge) ? profile.knowledge : [])
    .filter(item => item && allowed(item.a) && allowed(item.b) && !unsafeReply(item.b))
    .map(item => ({ item, score: (normalize(item.a).match(/[\p{L}]{4,}/gu) ?? []).filter(term => terms.has(term)).length }))
    .filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ item }) => ({ title: item.a.slice(0, 120), reference: item.b.slice(0, 350) }));
  const payload = providerPayload({
    message: message.slice(0, 800), stage: result.stage, qualification,
    history: history.filter(item => allowed(item.text) && !unsafeReply(item.text)).slice(-6)
      .map(item => ({ role: item.role, text: item.text.slice(0, 300) })),
    knowledge, style: { name: safeName, tone: profile.tone,
      personality: allowed(profile.personality) ? profile.personality.slice(0, 250) : '',
      preferences: allowed(profile.instructions) ? profile.instructions.slice(0, 650) : '' },
  }, profile.model);
  const reservation = Buffer.byteLength(JSON.stringify(payload)) + 512 + outputTokens;
  try {
    if (!await ledger.reserve(reservation, profile)) return { ...result, aiStatus: 'limite atingido' };
    const { decision, measured } = await callGemini(profile.model, env.GEMINI_API_KEY, payload, fetcher);
    if (measured) await ledger.settle(reservation, measured);
    if (!decision) return { ...result, aiStatus: 'resposta indisponível' };
    if (['atendimento humano', 'fora de escopo'].includes(decision.intent)) {
      return { ...result, aiStatus: 'ativa', source: 'handoff', handoff: true, intent: decision.intent,
        reply: 'Atendimento encaminhado para revisão humana.' };
    }
    const intent = result.intent === 'qualificacao' ? decision.intent : result.intent;
    const suggested = { consulta: 'Consulta', proposta: 'Proposta' }[intent];
    const advance = suggested === 'Consulta' && result.stage === 'Atendimento inicial' ||
      suggested === 'Proposta' && qualification.objetivo && ['Atendimento inicial', 'Consulta'].includes(result.stage);
    return { ...result, intent, stage: advance ? suggested : result.stage, source: 'ai', aiStatus: 'ativa',
      reply: qualification.objetivo ? nextQuestion : replies[decision.strategy] ?? greeting };
  } catch {
    return { ...result, aiStatus: 'indisponível' };
  }
}
