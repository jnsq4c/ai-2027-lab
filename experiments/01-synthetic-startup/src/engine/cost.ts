/**
 * Estimated token pricing for gemini-3.5-flash-lite (USD per 1M tokens).
 * Keeps a full 24-week batched simulation (~40k prompt + ~20k output tokens) around ~$0.01,
 * well under the $1.00 budget cap.
 */
export const MODEL_ID = 'gemini-3.5-flash-lite';
const INPUT_USD_PER_MILLION = 0.075;
const OUTPUT_USD_PER_MILLION = 0.30;

export function estimateTurnCostUsd(promptTokens: number, outputTokens: number): number {
  return (
    (promptTokens / 1_000_000) * INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * OUTPUT_USD_PER_MILLION
  );
}
