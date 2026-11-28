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

export function asksQualification(text) {
  const plain = conversationalText(text);
  if (!plain.includes('?') && !/\b(?:me diga|diga|informe|conte)\b/.test(plain)) return 'none';
  if (objectiveQuestion.test(plain) && timingQuestion.test(plain)) return 'both';
  if (objectiveQuestion.test(plain)) return 'objective';
  if (timingQuestion.test(plain)) return 'timing';
  return 'none';
}

export function isConversationalQuestion(text) {
  const plain = conversationalText(text).trim();
  if (/^(?:(?:oi+|ola|bom dia|boa tarde|boa noite)[!, .]*)(?:tudo bem|como vai)?[!?. ]*$/.test(plain)) return false;
  return /\?|\b(qual|quais|como|quando|onde|quanto|taxa|parcelas|condicoes|horario|requisitos|documentos)\b|\bo que\b/.test(plain);
}

export function locateFacts(messages, previous) {
  return {
    ...previous,
    objectiveKnown: previous.objectiveKnown || messages.some(text =>
      /\b(?:emprestimo|credito|financiamento|renegociacao|renegociar)\b/.test(conversationalText(text))),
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
