// OpenAI settings in one place, checked once when the server starts.
// A missing API key does NOT stop the server: everything else still works and
// the comparison endpoint answers "AI comparison is not configured" (503).
import { env } from './env.js';

const PLACEHOLDER_KEYS = ['', 'sk-your-openai-key'];
const REASONING_EFFORTS = ['', 'none', 'minimal', 'low', 'medium', 'high'];

function check(condition, message) {
  if (!condition) throw new Error(`OpenAI configuration: ${message}`);
}

check(env.openaiModel.trim().length > 0, 'OPENAI_MODEL must not be empty');
check(env.openaiTimeoutMs >= 5_000 && env.openaiTimeoutMs <= 300_000, 'OPENAI_TIMEOUT_MS must be 5000–300000');
check(
  Number.isInteger(env.openaiMaxOutputTokens) && env.openaiMaxOutputTokens >= 500 && env.openaiMaxOutputTokens <= 32_000,
  'OPENAI_MAX_OUTPUT_TOKENS must be a whole number 500–32000',
);
check(
  Number.isInteger(env.openaiMaxRetries) && env.openaiMaxRetries >= 0 && env.openaiMaxRetries <= 3,
  'OPENAI_MAX_RETRIES must be 0–3',
);
check(REASONING_EFFORTS.includes(env.openaiReasoningEffort), `OPENAI_REASONING_EFFORT must be one of: ${REASONING_EFFORTS.filter(Boolean).join(', ')}`);
check(env.openaiMaxInputChars >= 1_000 && env.openaiMaxInputChars <= 400_000, 'OPENAI_MAX_INPUT_CHARS must be 1000–400000');

export const openaiConfig = Object.freeze({
  isConfigured: !PLACEHOLDER_KEYS.includes(env.openaiApiKey.trim()),
  model: env.openaiModel.trim(),
  timeoutMs: env.openaiTimeoutMs,
  maxOutputTokens: env.openaiMaxOutputTokens,
  // Extra attempts the SDK makes for timeouts, 429 and 5xx errors (with backoff).
  // Kept low on purpose: every attempt can cost money.
  maxRetries: env.openaiMaxRetries,
  // Only sent when set. Reasoning models (e.g. the GPT-5 family) accept it; others may not.
  reasoningEffort: env.openaiReasoningEffort || null,
  // Longest combined text (old + new document) sent to the model. Guards cost and context size.
  maxInputChars: env.openaiMaxInputChars,
});

// A "pending" comparison older than this is treated as abandoned (e.g. the
// server restarted mid-request) and may be retried.
export const STALE_PENDING_MS = openaiConfig.timeoutMs * (openaiConfig.maxRetries + 1) + 60_000;
