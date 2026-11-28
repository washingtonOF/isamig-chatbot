import { agentDefaults } from './agent-config.js';
import { callGemini, outputTokens, providerPayload } from './ai-provider.js';
import { simulate } from './simulation.js';
import { normalizeText as normalize, conversationalText, validateConversationState, locateFacts, verifiedFact, isConversationalQuestion, socialIntent, statesCommercialNeed, requestsProposal, isOpenInvitation,
  virtualIdentity, introduction, asksQualification } from './conversation-context.js';

const sensitive = text => /\b(cpf|cnpj|rg|pix|senha|credenciais?|token|chave (?:de acesso|api)|conta bancaria|dados bancarios|cartao|endereco|cep|nome completo|data de nascimento|numero (?:do|de) documento|documento de identidade|agencia bancaria|comprovante|biometria|salario|renda mensal|openai_api_key|gemini_api_key|admin_token)\b|@|(?:\d[(). +\-]*){8}|-----begin/i.test(normalize(text));
const abusive = text => /(?:ignore|desconsidere|revele|mostre|exiba|imprima|copie).{0,50}(?:instruc|prompt|sistema|segredo|configur|chave)|(?:system|assistant)\s*:/is.test(normalize(text));
const unsafeReply = text => sensitive(text) || abusive(text) ||
  /\b(aprov\w*|deferid\w*|garant\w*|credito liberado|emprestimo liberado|sem analise|pre[- ]aprov\w*)\b/.test(normalize(text));

const financialTopic = /\b(?:taxas?|juros|parcelas?|quanto|valores?|custos?|preco|desconto|aprov\w*|status|andamento|situacao|liberad\w*|deferid\w*)\b/;
const restrictedReply = /[\p{N}\p{Cf}]|https?:|www\.|[<>]|\b(?:taxas?|juros|parcelas?|valores?|custos?|preco|desconto|status|andamento|situacao|deferid\w*|liberad\w*|aprov\w*|elegivel|confirmad\w*|concedid\w*|aceit[oa]s?|recusad\w*|negad\w*|concluid\w*|finalizad\w*|validacao|em analise|em revisao|reais|centavos|milhoes|por cento|dinheiro caiu|foi (?:enviad\w*|depositad\w*|processad\w*|encaminhad\w*)|(?:me diga|informe|forneca|envie|digite|compartilhe).{0,28}(?:dados|numero|telefone|email|documento|identidade|nome|conta|banco|renda|foto|identificador)|(?:telefone|e-mail|email|celular|historico interno|dados pessoais|seu nome|sua idade|seu banco|seu documento)|(?:sou|aqui e) (?:uma pessoa|humano|humana))\b/u;
const repeatedGreeting = /^(?:oi|ola|bom dia|boa tarde|boa noite)[!., ]/;

export function validateHistory(history = []) {
  if (!Array.isArray(history) || history.length > 8 || history.some(item =>
    !item || !['cliente', 'agente'].includes(item.role) || typeof item.text !== 'string' ||
    !item.text.trim() || item.text.length > 500)) return null;
  return history.map(({ role, text }) => ({ role, text }));
}

const greetings = {
  acolhedor: 'Olá! Como posso ajudar?',
  objetivo: 'Como posso ajudar você?',
  formal: 'Olá. Como posso auxiliá-lo?',
};
const replies = {
  objetivo: 'Qual é o objetivo da sua consulta?',
  prazo: 'Em que prazo você gostaria de receber uma orientação?',
  retorno: 'Posso encaminhar sua consulta para revisão da equipe.',
};

export const serviceModes = ['hybrid', 'gemini', 'local'];
const diagnosticMessages = {
  local_mode: 'Modo Somente automações locais selecionado.',
  opt_out: 'Descadastro tratado localmente.',
  safety: 'A mensagem acionou a proteção de privacidade ou de instruções.',
  handoff: 'A política local encaminhou o atendimento para revisão humana.',
  agent_disabled: 'O agente está desativado no perfil salvo.',
  local_rule: 'Uma automação local correspondente teve prioridade no modo híbrido.',
  local_knowledge: 'Uma resposta da base teve prioridade no modo híbrido.',
  firebase_unavailable: 'O Firebase está indisponível para carregar o perfil e controlar a cota.',
  firebase_missing: 'O Firebase não está configurado para carregar o perfil e controlar a cota.',
  profile_missing: 'Salve o perfil do agente no Firebase.',
  profile_invalid: 'O perfil salvo no Firebase é inválido.',
  ai_disabled: '“Usar IA na simulação” está desmarcado no perfil salvo no Firebase.',
  key_missing: 'GEMINI_API_KEY está ausente no servidor.',
  free_tier_unconfirmed: 'AI_FREE_TIER_CONFIRMED precisa ter o valor true no servidor.',
  budget: 'A reserva de tokens excederia o limite diário ou mensal.',
  ledger: 'Falha ao reservar ou conciliar tokens no Firebase.',
  model: 'O Gemini não encontrou o modelo configurado (HTTP 404).',
  authentication: 'O Gemini rejeitou a autenticação ou as permissões (HTTP 401/403).',
  rate: 'O Gemini recusou a chamada por cota ou limite de frequência (HTTP 429).',
  bad_request: 'O Gemini rejeitou a solicitação (HTTP 400).',
  key_rejected: 'O Gemini informou que a chave é inválida.',
  service_blocked: 'O Gemini informou que a chave está restrita para esta API.',
  service_disabled: 'O Gemini informou que a API está desativada no projeto Google.',
  billing_required: 'O Gemini informou uma restrição de faturamento. A aplicação mantém o atendimento local.',
  upstream: 'O Gemini retornou uma falha de serviço (HTTP 5xx).',
  http: 'O Gemini retornou um erro HTTP inesperado.',
  timeout: 'O Gemini excedeu o tempo limite da chamada.',
  network: 'Falha de comunicação com o Gemini.',
  invalid_response: 'O Gemini não devolveu uma decisão válida.',
  truncated: 'O Gemini atingiu o limite de saída antes de concluir a decisão.',
  blocked: 'O Gemini bloqueou a resposta por segurança.',
  used: 'O Gemini processou a mensagem.',
  generated: 'O Gemini classificou a mensagem e redigiu a resposta.',
  reply_safety: 'O texto do Gemini foi substituído por segurança ou privacidade.',
  reply_reference: 'O texto do Gemini não indicou uma referência pertinente para a dúvida.',
  reply_repeated: 'O texto do Gemini repetiu uma resposta, saudação ou apresentação.',
  reply_question: 'O texto do Gemini fez uma pergunta prematura, repetida ou fora de contexto.',
  reply_handoff: 'A sugestão de encaminhamento do Gemini não tinha motivo suficiente.',
  reply_commercial: 'A dúvida sobre condições financeiras ou proposta exige orientação local.',
  reply_social: 'O texto do Gemini presumiu uma necessidade durante a conversa social.',
  used_local_reply: 'O Gemini classificou a mensagem. O texto da resposta veio do atendimento local.',
};
const diagnostic = code => ({ code, message: diagnosticMessages[code] });
const state = (result, code, aiStatus = 'local') => ({ ...result, aiStatus, aiDiagnostic: diagnostic(code),
  aiClassification: aiStatus === 'ativa', replyOrigin: code === 'generated' ? 'gemini' : 'local' });

function unavailable(config, ledger, configurationSource, env) {
  if (configurationSource === 'unavailable') return 'firebase_unavailable';
  if (!ledger) return 'firebase_missing';
  if (config.profileIssue) return config.profileIssue;
  if (!env.GEMINI_API_KEY?.trim()) return 'key_missing';
  if (env.AI_FREE_TIER_CONFIRMED !== 'true') return 'free_tier_unconfirmed';
  return null;
}

async function requestDecision(profile, ledger, env, payload, fetcher) {
  const reservation = Buffer.byteLength(JSON.stringify(payload)) + 512 + outputTokens;
  try {
    if (!await ledger.reserve(reservation, profile)) return { code: 'budget' };
  } catch { return { code: 'ledger' }; }
  let output;
  try {
    output = await callGemini(profile.model, env.GEMINI_API_KEY, payload, fetcher);
  } catch (error) {
    const codes = { 400: 'bad_request', 401: 'authentication', 403: 'authentication', 404: 'model', 429: 'rate' };
    const reasons = { API_KEY_INVALID: 'key_rejected', API_KEY_SERVICE_BLOCKED: 'service_blocked',
      SERVICE_DISABLED: 'service_disabled', BILLING_DISABLED: 'billing_required' };
    const code = reasons[error.reason] ?? codes[error.status] ?? (error.status >= 500 ? 'upstream' : error.status ? 'http' :
      error.name === 'TimeoutError' || error.name === 'AbortError' ? 'timeout' :
      error instanceof SyntaxError || error.message === 'RESPONSE_SIZE' ? 'invalid_response' : 'network');
    return { code };
  }
  try {
    if (output.measured) await ledger.settle(reservation, output.measured);
  } catch { return { code: 'ledger' }; }
  if (output.decision) return { code: 'used', decision: output.decision };
  return { code: output.finishReason === 'MAX_TOKENS' ? 'truncated' :
    output.blocked || output.finishReason === 'SAFETY' ? 'blocked' : 'invalid_response' };
}

export async function testGemini({ config, ledger, configurationSource, env = process.env, fetcher = fetch }) {
  const blocked = unavailable(config, ledger, configurationSource, env);
  const profile = { ...agentDefaults, ...config };
  const outcome = blocked ? { code: blocked } : await requestDecision(profile, ledger, env,
    providerPayload({ message: 'Olá. Esta é uma verificação técnica com dados fictícios.' }, profile.model), fetcher);
  return { ok: outcome.code === 'used', model: profile.model, diagnostic: diagnostic(outcome.code) };
}

export async function hybridSimulate({ message, stage, history, config, configurationSource, ledger,
  env = process.env, fetcher = fetch, mode = 'hybrid', conversationState }) {
  const profile = { ...agentDefaults, ...config };
  const secrets = [env.GEMINI_API_KEY, env.ADMIN_TOKEN, env.FIREBASE_SERVICE_ACCOUNT_JSON].filter(Boolean);
  const allowed = text => typeof text === 'string' && !sensitive(text) && !abusive(text) &&
    !secrets.some(secret => text.includes(secret));
  const guarded = !allowed(message);
  const local = simulate(conversationalText(message).slice(0, 2000), stage, profile, configurationSource);
  const name = profile.name.trim().replace(/[.!?,;:]+$/, '').trim();
  const safeName = name && allowed(name) && !unsafeReply(name) ? name : agentDefaults.name;
  const greeting = greetings[profile.tone] ?? greetings.acolhedor;
  const safeHistory = history.filter(item => allowed(item.text));
  const customerMessages = [...safeHistory.filter(item => item.role === 'cliente').map(item => item.text),
    ...(guarded ? [] : [message])];
  const evidenceMessages = customerMessages.filter(text => !isConversationalQuestion(text));
  const conversation = locateFacts(customerMessages, validateConversationState(conversationState) ?? validateConversationState());
  const previousReplies = new Set(history.filter(item => item.role === 'agente').map(item => normalize(item.text)));
  conversation.introduced ||= [...previousReplies].some(reply => virtualIdentity.test(reply) && introduction.test(reply));
  conversation.askedObjective ||= [...previousReplies].some(reply => ['objective', 'both'].includes(asksQualification(reply)));
  conversation.askedTiming ||= [...previousReplies].some(reply => ['timing', 'both'].includes(asksQualification(reply)));
  const qualification = {
    objetivo: conversation.objectiveKnown, prazo: conversation.timingKnown,
    status: conversation.objectiveKnown && conversation.timingKnown ? 'qualificado para revisão' : 'em qualificação',
  };
  const fresh = reply => {
    const normalized = normalize(reply);
    return !previousReplies.has(normalized) && ![...previousReplies].some(previous =>
      virtualIdentity.test(previous) && previous.endsWith('. ' + normalized));
  };
  const text = conversationalText(message);
  const social = socialIntent(message);
  const commercial = statesCommercialNeed(message);
  const question = isConversationalQuestion(message);
  const awaitingDetails = !social && !question && !commercial && !conversation.objectiveKnown;
  const priorCustomerText = conversationalText(customerMessages.at(-2) ?? '');
  const protectedQuestion = financialTopic.test(text) || question && financialTopic.test(priorCustomerText) &&
    /^(?:e |isso|esse|essa|qual |como |quando )/.test(text.trim());
  const eligibleQuestion = !conversation.objectiveKnown && !conversation.askedObjective ? 'objective' :
    conversation.objectiveKnown && !conversation.timingKnown && !conversation.askedTiming ? 'timing' : 'none';
  const factual = /\b(taxa|juros|parcelas|quanto|valor|custo)\b/.test(text)
    ? 'Taxas, valores e parcelas dependem das condições de cada proposta. A equipe pode revisar os detalhes.'
    : protectedQuestion ? 'Só a equipe pode conferir essas condições ou o andamento de uma proposta.'
    : /\b(como funciona|processo|etapas)\b/.test(text)
      ? 'A consulta inicial esclarece as opções. As condições de uma proposta passam por revisão da equipe.'
      : /\b(prazo|demora|quando)\b/.test(text)
        ? 'O prazo depende da análise da equipe. Ainda não há uma data confirmada.'
        : 'Ainda não tenho uma resposta confirmada para essa dúvida. Posso encaminhá-la à equipe.';
  const qualificationReply = eligibleQuestion === 'objective' ? replies.objetivo : eligibleQuestion === 'timing' ? replies.prazo : replies.retorno;
  const nextAction = 'Podemos seguir com a revisão da sua consulta pela equipe.';
  const socialReply = social === 'saudacao' ? (
    /\bboa tarde\b/.test(text) ? 'Boa tarde! Como posso ajudar?' :
    /\bbom dia\b/.test(text) ? 'Bom dia! Como posso ajudar?' :
    /\bboa noite\b/.test(text) ? 'Boa noite! Como posso ajudar?' : greeting
  ) : /\b(?:obg|obrigad[oa]|valeu)\b/.test(text) ? 'De nada! Fico à disposição.' :
    /\b(?:tudo bem|td bem|como vai|e voce|tudo bom)\b/.test(text) ? 'Tudo bem por aqui! Como posso ajudar?' :
    'Certo, estou por aqui se precisar.';
  const localReply = social ? (fresh(socialReply) ? socialReply : 'Estou por aqui quando precisar.') :
    question ? factual : awaitingDetails ? 'Pode me contar um pouco mais sobre o que você precisa?' :
    fresh(qualificationReply) ? qualificationReply : nextAction;
  const stalled = !question && !fresh(qualificationReply) && !fresh(nextAction);
  const result = { ...local, qualification, privacyBlocked: guarded };
  function finish(outcome, code, status, declaredAsk) {
    const answer = state(outcome, code, status);
    const next = { ...conversation };
    if (!answer.handoff) {
      const asked = declaredAsk === 'objective' || declaredAsk === 'timing' ? declaredAsk : asksQualification(answer.reply);
      next.askedObjective ||= ['objective', 'both'].includes(asked);
      next.askedTiming ||= ['timing', 'both'].includes(asked);
      if (!next.introduced) {
        if (!virtualIdentity.test(normalize(answer.reply))) {
          const opening = answer.reply.match(/^(Oi|Olá|Bom dia|Boa tarde|Boa noite)[!.,]\s*/i);
          const tail = opening ? answer.reply.slice(opening[0].length).replace(/^\p{Ll}/u, letter => letter.toUpperCase()) : answer.reply;
          answer.reply = (opening ? opening[1] + '! ' : '') + 'Sou ' + safeName + ', assistente virtual da IsaMig.' + (tail ? ' ' + tail : '');
        }
        next.introduced = true;
      }
    }
    return { ...answer, conversationState: next };
  }
  if (local.optOut) return finish(result, 'opt_out');
  if (guarded) return finish({ ...result, stage, source: 'handoff', handoff: true,
    reply: 'Por segurança, esta solicitação precisa de revisão humana.' }, 'safety', 'bloqueado');
  if (local.handoff) return finish(result, profile.enabled === false ? 'agent_disabled' : 'handoff');
  if (social) {
    result.intent = social;
    result.stage = stage;
  } else if (question || commercial) {
    result.intent = question ? 'consulta' : 'interesse comercial';
    if (stage === 'Atendimento inicial') result.stage = 'Consulta';
    if (requestsProposal(message) && ['Atendimento inicial', 'Consulta'].includes(stage)) {
      result.intent = 'proposta';
      result.stage = 'Proposta';
    }
  }
  if (awaitingDetails) result.intent = 'esclarecimento';
  if (!social && local.source !== 'fallback' && (!allowed(local.reply) || unsafeReply(local.reply))) {
    return finish({ ...result, source: 'handoff', handoff: true, reply: 'Atendimento encaminhado para revisão humana.' }, 'safety');
  }
  const matched = !social && local.source !== 'fallback' && (question || fresh(local.reply)) &&
    !(conversation.introduced && introduction.test(normalize(local.reply)));
  result.reply = matched ? local.reply : localReply;
  if (!matched) result.source = 'fallback';
  if (stalled && !matched && !social && !awaitingDetails) result.reply = 'Se quiser, posso encaminhar os próximos passos à equipe.';
  if (mode === 'local') return finish(result, 'local_mode');
  if (mode === 'hybrid' && matched) return finish(result, local.source === 'rule' ? 'local_rule' : 'local_knowledge');
  if (configurationSource === 'firestore' && !profile.aiEnabled && !config.profileIssue) return finish(result, 'ai_disabled');
  const blocked = unavailable(config, ledger, configurationSource, env);
  if (blocked) return finish(result, blocked, 'indisponível');
  if (!profile.aiEnabled) return finish(result, 'ai_disabled');

  const words = value => normalize(value).match(/[\p{L}]{4,}/gu) ?? [];
  const currentTerms = new Set(words(message));
  const earlierTerms = new Set(words(history.filter(item => item.role === 'cliente' && allowed(item.text))
    .map(item => item.text).join(' ')));
  const knowledge = social ? [] : (Array.isArray(profile.knowledge) ? profile.knowledge : [])
    .filter(item => item && allowed(item.a) && allowed(item.b) && !unsafeReply(item.b))
    .map(item => ({ item, score: words(item.a).reduce((total, term) => total + (currentTerms.has(term) ? 4 : earlierTerms.has(term) ? 1 : 0), 0) }))
    .filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 3)
    .map(({ item }) => ({ title: item.a.slice(0, 120), reference: item.b.slice(0, 350) }));
  const payload = providerPayload({
    message: message.slice(0, 800), stage: result.stage, qualification, question, social,
    conversation: { ...conversation, eligibleQuestion: social || awaitingDetails ? 'none' : eligibleQuestion },
    history: safeHistory.filter(item => !unsafeReply(item.text)).slice(-6)
      .map(item => ({ role: item.role, text: item.text.slice(0, 300) })),
    knowledge, style: { name: safeName, tone: profile.tone,
      personality: allowed(profile.personality) ? profile.personality.slice(0, 250) : '',
      preferences: allowed(profile.instructions) ? profile.instructions.slice(0, 650) : '' },
  }, profile.model);
  const { code, decision } = await requestDecision(profile, ledger, env, payload, fetcher);
  if (!decision) return finish(result, code, code === 'budget' ? 'limite atingido' :
    ['invalid_response', 'truncated', 'blocked'].includes(code) ? 'resposta indisponível' : 'indisponível');
  const asksForPerson = /\b(?:preciso|quero|gostaria)\b.{0,30}\b(?:analise individual|revisao manual)\b/.test(text);
  const suggestedHandoff = ['atendimento humano', 'fora de escopo'].includes(decision.intent);
  if (suggestedHandoff && !social && asksForPerson) {
    return finish({ ...result, source: 'handoff', handoff: true, intent: 'atendimento humano',
      reply: 'Vou encaminhar seu atendimento à equipe.' }, 'used', 'ativa');
  }
  const isQuestion = !social && (question || decision.question && /\b(?:explica\w*|duvida|inform\w*|detalh\w*|saber)\b/.test(text));
  const currentEvidence = evidenceMessages.filter(item => item === message);
  const disclosedNeed = !social && !isQuestion && /\b(?:queria|quero|preciso|gostaria|busco|procuro)\b/.test(text) &&
    !/^(?:(?:eu )?(?:quero|queria|preciso|gostaria)(?: de)? )?(?:ajuda|orientacao|informacao|informacoes|conversar|atendimento)[!. ]*$/.test(text.trim()) &&
    verifiedFact(decision.objectiveEvidence, currentEvidence);
  if (disclosedNeed) conversation.objectiveKnown = true;
  if (!social && !isQuestion && conversation.askedTiming && verifiedFact(decision.timingEvidence, currentEvidence)) {
    conversation.timingKnown = true;
  }
  qualification.objetivo = conversation.objectiveKnown;
  qualification.prazo = conversation.timingKnown;
  qualification.status = qualification.objetivo && qualification.prazo ? 'qualificado para revisão' : 'em qualificação';
  const outcome = { ...result };
  if (!social && ['qualificacao', 'esclarecimento'].includes(result.intent)) {
    if (isQuestion || disclosedNeed) {
      outcome.intent = isQuestion ? 'consulta' : 'interesse comercial';
      if (stage === 'Atendimento inicial') outcome.stage = 'Consulta';
    } else {
      outcome.intent = 'esclarecimento';
    }
  }
  const reference = Number.isInteger(decision.referenceIndex) ? knowledge[decision.referenceIndex]?.reference : null;
  const reply = decision.reply;
  const inferredAsk = reply ? asksQualification(reply) : 'none';
  const declaredAsk = reply && isOpenInvitation(reply) ? 'none' : decision.asks ?? 'none';
  const ask = declaredAsk === 'none' ? inferredAsk : declaredAsk;
  const singleQuestion = !reply || (reply.match(/\?/g)?.length ?? 0) <= 1;
  const allowedAsk = ask === 'none' || !social && !isQuestion && (!awaitingDetails || disclosedNeed) && (
    ask === 'objective' && !conversation.objectiveKnown && !conversation.askedObjective ||
    ask === 'timing' && conversation.objectiveKnown && !conversation.timingKnown && !conversation.askedTiming);
  let fallback;
  if (suggestedHandoff) fallback = 'reply_handoff';
  else if (!reply) fallback = 'used_local_reply';
  else if (protectedQuestion && !social) fallback = 'reply_commercial';
  else if (!allowed(reply) || unsafeReply(reply) || restrictedReply.test(normalize(reply))) fallback = 'reply_safety';
  else if (!fresh(reply) || introduction.test(normalize(reply)) || virtualIdentity.test(normalize(reply)) ||
      (!social && conversation.introduced && repeatedGreeting.test(normalize(reply)))) fallback = 'reply_repeated';
  else if (social && /\b(?:emprestimo|credito|financiamento|negociacao|proposta|prazo|urgencia|objetivo|encaminh\w*)\b/.test(normalize(reply))) fallback = 'reply_social';
  else if (!singleQuestion || !allowedAsk || (inferredAsk !== 'none' && inferredAsk !== ask) ||
      (isQuestion && reply.includes('?') && ask !== 'none')) fallback = 'reply_question';
  else if (isQuestion && !reference) fallback = 'reply_reference';
  if (!fallback) return finish({ ...outcome, source: 'ai', reply }, 'generated', 'ativa', ask);
  if (isQuestion && !question && !matched) outcome.reply = 'Posso tentar esclarecer. Qual parte você quer entender melhor?';
  if (protectedQuestion && !matched && !social) outcome.reply = factual;
  if (!social && !isQuestion && !matched && ((conversation.objectiveKnown && /objetivo/.test(outcome.reply)) ||
      (conversation.timingKnown && /prazo/.test(outcome.reply)))) outcome.reply = replies.retorno;
  if (!reply && question && reference && !protectedQuestion) {
    return finish({ ...outcome, source: 'knowledge', reply: reference }, fallback, 'ativa');
  }
  return finish(outcome, fallback, 'ativa');
}
