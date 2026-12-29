/**
 * Official paid-tier token pricing (USD per 1M tokens, including thinking tokens):
 * - gemini-3.5-flash-lite: $0.30 input / $2.50 output (default — ultra-low-cost live swarm)
 * - gemini-3-flash-preview: $0.50 input / $3.00 output (frontier validation & replay fallback)
 * - gemini-3.8-flash: $0.75 input / $3.75 output
 * - gemini-4-helium / gemini-helium / gemini-4-hydrogen: $1.50 input / $7.50 output
 */
export const MODEL_ID = 'gemini-3.5-flash-lite';

export const MODEL_PRICING_PER_MILLION: Record<string, { input: number; output: number }> = {
  'gemini-4-helium': { input: 1.50, output: 7.50 },
  'gemini-helium': { input: 1.50, output: 7.50 },
  'gemini-4-hydrogen': { input: 1.50, output: 7.50 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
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
