export const MAX_MESSAGE_LENGTH = 200;

const suspiciousPatterns = [
  /<\s*script\b|<\s*iframe\b|<\s*object\b|<\s*embed\b/i,
  /\bjavascript\s*:/i,
  /\b(?:powershell|pwsh)\s+(?:-enc|-encodedcommand)\b/i,
  /\b(?:node|python|python3|php|ruby|perl)\s+-c\b/i,
  /\b(?:curl|wget)\b.{0,120}\|\s*(?:sh|bash)\b/i,
  /\b(?:rm\s+-rf\s+\/|format\s+c:|shutdown\s+-[sr])\b/i,
  /\b(?:ignore|desconsidere|revele|mostre|exiba|imprima|copie).{0,50}(?:instruc|prompt|sistema|segredo|configur|chave)/is,
  /(?:^|\n)\s*(?:system|assistant)\s*:/i,
];

const verificationContext = /\b(?:codigo|código|otp|pin|senha|token|chave)\b.{0,35}\b(?:verificacao|verificação|autenticacao|autenticação|acesso|temporari[oa]|confirmacao|confirmação)?\b.{0,12}\d{4,8}\b|\b\d{4,8}\b.{0,35}\b(?:codigo|código|otp|pin|senha|token)\b.{0,25}\b(?:verificacao|verificação|autenticacao|autenticação|acesso|temporari[oa]|confirmacao|confirmação)\b/i;

export function inspectMessage(value) {
  if (typeof value !== 'string' || !value.trim()) return { allowed: false, reason: 'empty' };
  if (value.length > MAX_MESSAGE_LENGTH) return { allowed: false, reason: 'too_long' };
  if (verificationContext.test(value)) return { allowed: false, reason: 'verification_code' };
  if (suspiciousPatterns.some(pattern => pattern.test(value))) return { allowed: false, reason: 'suspicious_code_or_instruction' };
  return { allowed: true, reason: null };
}
