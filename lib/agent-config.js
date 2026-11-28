export const models = ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];
export const agentDefaults = {
  name: 'Assistente IsaMig', instructions: '', enabled: true, personality: '', tone: 'acolhedor',
  aiEnabled: false, model: models[0], dailyTokens: 10000, monthlyTokens: 100000,
};
export const tones = ['acolhedor', 'objetivo', 'formal'];

export function validateAgent(input) {
  if (!input || typeof input.name !== 'string' || typeof input.instructions !== 'string' ||
      typeof input.enabled !== 'boolean') return null;
  const { name, instructions, enabled, personality, tone, aiEnabled, model, dailyTokens, monthlyTokens } =
    { ...agentDefaults, ...input };
  if (!name.trim() || name.length > 120 || instructions.length > 4000 ||
      typeof personality !== 'string' || personality.length > 400 || !tones.includes(tone) ||
      typeof aiEnabled !== 'boolean' || !models.includes(model) || !Number.isSafeInteger(dailyTokens) ||
      !Number.isSafeInteger(monthlyTokens) || dailyTokens < 0 || monthlyTokens < dailyTokens ||
      monthlyTokens > 1000000 || dailyTokens > 100000) return null;
  return { name: name.trim(), instructions, enabled, personality, tone, aiEnabled, model, dailyTokens, monthlyTokens };
}

export function providerStatus(env = process.env) {
  return { provider: 'gemini', available: env.AI_FREE_TIER_CONFIRMED === 'true' && Boolean(env.GEMINI_API_KEY) };
}
