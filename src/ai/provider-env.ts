/** Check if the environment has an API key that pi-ai would discover for this provider. */
export function hasEnvApiKey(provider: string): boolean {
  const envMap: Record<string, string[]> = {
    anthropic: ['ANTHROPIC_API_KEY'],
    openai: ['OPENAI_API_KEY'],
    'openai-codex': ['OPENAI_API_KEY'],
    'opencode-go': ['OPENCODE_API_KEY'],
    google: ['GEMINI_API_KEY'],
    groq: ['GROQ_API_KEY'],
    xai: ['XAI_API_KEY'],
    openrouter: ['OPENROUTER_API_KEY'],
    mistral: ['MISTRAL_API_KEY'],
  };
  const vars = envMap[provider];
  return vars ? vars.some((v) => !!process.env[v]) : false;
}
