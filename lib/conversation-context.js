export const normalizeText = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function conversationalText(text) {
  return normalizeText(text)
    .replace(/\b(?:qto|qnto|qnt)\b/g, 'quanto')
    .replace(/\b(?:qnd|qdo)\b/g, 'quando')
    .replace(/\b(?:oq|o q)\b/g, 'o que')
    .replace(/\b(?:cm|cmo)\b/g, 'como')
    .replace(/\b(?:n|naum)\b/g, 'nao')
    .replace(/\b(?:emprestmo|emprestino|empretimo)\b/g, 'emprestimo')
    .replace(/\b(?:financiamnto|finaciamento)\b/g, 'financiamento')
    .replace(/\b(?:proposta|propostaa)\b/g, 'proposta');
}

export function validateConversationState(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = ['objectiveKnown', 'timingKnown', 'introduced', 'askedObjective', 'askedTiming'];
  if (fields.some(key => value[key] !== undefined && typeof value[key] !== 'boolean')) return null;
  return Object.fromEntries(fields.map(key => [key, value[key] === true]));
}

export const virtualIdentity = /\b(?:assistente|atendente) virtual\b/;
export const introduction = /\b(?:sou|eu sou|me chamo|meu nome e|aqui e)\b/;
export const objectiveQuestion = /\b(?:objetivo|finalidade|que tipo|qual tipo|para que|o que (?:voce )?(?:busca|procura|precisa))\b/;
export const timingQuestion = /\b(?:prazo|quando|urgencia|para que dia|em quanto tempo|sem pressa|pra quando)\b/;

export function isOpenInvitation(text) {
  return /(?:^|[!.]\s*)(?:como (?:posso|podemos) (?:te |lhe )?ajudar|em que posso (?:te |lhe )?ajudar|o que (?:voce )?(?:precisa|procura))(?: hoje)?\?$/i
    .test(conversationalText(text).trim());
}

export function asksQualification(text) {
  const plain = conversationalText(text);
  if (isOpenInvitation(plain)) return 'none';
  if (!plain.includes('?') && !/\b(?:me diga|diga|informe|conte)\b/.test(plain)) return 'none';
  if (objectiveQuestion.test(plain) && timingQuestion.test(plain)) return 'both';
  if (objectiveQuestion.test(plain)) return 'objective';
  if (timingQuestion.test(plain)) return 'timing';
  return 'none';
}

const greetingWords = /\b(?:oi+|ola|opa|e ai|bom dia|boa tarde|boa noite)\b/g;
const socialWords = /\b(?:tudo bem|td bem|tudo bom|td bom|como vai|como voce esta|e voce|beleza|blz|obrigad[oa]|obg|valeu|tmj|tudo certo|por aqui|entendi|ta bom|certo|ok|show)\b/g;
const commercialSubject = /\b(?:emprestimo|credito|financiamento|renegocia\w*|dividas?|proposta|cotacao|orcamento)\b/;
const requestWords = /\b(?:quero|queria|gostaria|preciso|busco|procuro|tenho interesse|to precisando)\b/;

export function socialIntent(text) {
  const plain = conversationalText(text);
  if (plain.replace(greetingWords, '').replace(socialWords, '').replace(/[^\p{L}\p{N}]/gu, '')) return null;
  if (plain.search(greetingWords) !== -1) return 'saudacao';
  return plain.search(socialWords) !== -1 ? 'conversa social' : null;
}

export function isConversationalQuestion(text) {
  const plain = conversationalText(text);
  return !socialIntent(text) &&
    (/\?|\b(qual|quais|como|quando|onde|quanto|taxa|parcelas|condicoes|horario|requisitos|documentos)\b|\b(?:o que|quero saber|queria saber|gostaria de saber|pode explicar|pode detalhar)\b/.test(plain));
}

export function statesCommercialNeed(text) {
  const plain = conversationalText(text).trim();
  if (/\b(?:nao (?:quero|preciso|busco|procuro|tenho interesse)|saber (?:da|do|sobre)|minha proposta|meu financiamento)\b/.test(plain)) return false;
  return commercialSubject.test(plain) && (requestWords.test(plain) ||
    /^(?:emprestimo|credito|financiamento|renegociacao|proposta|cotacao|orcamento)[!. ]*$/.test(plain));
}

export function requestsHuman(text) {
  const plain = conversationalText(text).trim();
  if (/\bnao (?:quero|preciso|gostaria)\b/.test(plain)) return false;
  return /^(?:atendente|humano|atendimento humano)[!. ]*$/.test(plain) ||
    /\b(?:falar|fala|conversar|conversa|passa\w*|transf\w*)\b.{0,35}\b(?:atendente|human[oa]|pessoa|gente|equipe|alguem)\b/.test(plain) ||
    /\b(?:quero|preciso(?: de)?) (?:um |uma |do |da )?(?:atendente|atendimento humano|pessoa)\b/.test(plain);
}

export function requestsProposal(text) {
  const plain = conversationalText(text).trim();
  return /\b(?:proposta|cotacao|orcamento)\b/.test(plain) && statesCommercialNeed(text) &&
    !isConversationalQuestion(text) && !/\b(?:minha|meu|anterior|status|andamento|situacao)\b/.test(plain);
}

export function locateFacts(messages, previous) {
  return {
    ...previous,
    objectiveKnown: previous.objectiveKnown || messages.some(statesCommercialNeed),
    timingKnown: previous.timingKnown || messages.some(text =>
      !isConversationalQuestion(text) && /\b(?:hoje|amanha|(?:n?esta|proxima) semana|(?:n?este|proximo) mes|sem pressa|\d{1,2} dias)\b/.test(conversationalText(text))),
  };
}

export function verifiedFact(evidence, messages) {
  if (typeof evidence !== 'string') return false;
  const quote = conversationalText(evidence).trim();
  return /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(quote) && quote.length >= 4 &&
    messages.some(text => conversationalText(text).includes(quote));
}
