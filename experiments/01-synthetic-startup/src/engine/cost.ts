/**
 * Official paid-tier token pricing (USD per 1M tokens, including thinking tokens):
 * - gemini-helium: $1.50 input / $7.50 output (default — high-entropy persona coherence)
 * - gemini-3.5-flash-lite: $0.30 input / $2.50 output (ultra-low-cost fallback)
 */
export const MODEL_ID = 'gemini-3.5-flash-lite';

export const MODEL_PRICING_PER_MILLION: Record<string, { input: number; output: number }> = {
  'gemini-helium': { input: 1.50, output: 7.50 },
  'gemini-4-hydrogen': { input: 1.50, output: 7.50 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
};

export const INPUT_USD_PER_MILLION = MODEL_PRICING_PER_MILLION[MODEL_ID].input;
export const OUTPUT_USD_PER_MILLION = MODEL_PRICING_PER_MILLION[MODEL_ID].output;

export function estimateTurnCostUsd(
  promptTokens: number,
  outputTokens: number,
  modelName: string = MODEL_ID
): number {
  const rates = MODEL_PRICING_PER_MILLION[modelName] ?? MODEL_PRICING_PER_MILLION[MODEL_ID];
  return (
    (promptTokens / 1_000_000) * rates.input +
    (outputTokens / 1_000_000) * rates.output
  );
}
