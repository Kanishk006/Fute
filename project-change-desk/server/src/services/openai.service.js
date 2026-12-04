// The ONLY file that talks to OpenAI. It:
//   - creates one SDK client (API key from the server environment only)
//   - asks for a response that must match a JSON Schema ("Structured Outputs")
//   - validates the parsed JSON again with Zod (never trust model output)
//   - turns every failure into an AiServiceError with a SAFE message.
//     OpenAI's own error messages are never passed on, because some of them
//     contain part of the API key (e.g. "Incorrect API key provided: sk-ab…").
import OpenAI from 'openai';
import { env } from '../config/env.js';
import { openaiConfig } from '../config/openai.js';

export class AiServiceError extends Error {
  /**
   * @param {string} code        stable code, stored on the comparison and shown in the UI
   * @param {string} message     safe, user-facing message
   * @param {number} httpStatus  status our API returns
   * @param {boolean} retryable  whether trying again later could succeed
   */
  constructor(code, message, httpStatus, retryable) {
    super(message);
    this.name = 'AiServiceError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.retryable = retryable;
  }
}

// ---------- Client (replaceable in tests, so tests never call the real API) ----------

let client = null;

function getClient() {
  if (client) return client;
  if (!openaiConfig.isConfigured) {
    throw new AiServiceError('AI_NOT_CONFIGURED', 'AI comparison is not configured on the server (OPENAI_API_KEY is missing)', 503, false);
  }
  client = new OpenAI({
    apiKey: env.openaiApiKey,
    timeout: openaiConfig.timeoutMs, // per attempt
    maxRetries: openaiConfig.maxRetries, // SDK retries timeouts/429/5xx with exponential backoff
  });
  return client;
}

/** Tests inject a fake client here: setOpenAIClient({ responses: { create: async () => ... } }) */
export function setOpenAIClient(fakeClient) {
  client = fakeClient;
}

// ---------- Error mapping ----------

function toAiServiceError(err) {
  if (err instanceof AiServiceError) return err;
  if (err instanceof OpenAI.APIConnectionTimeoutError) {
    return new AiServiceError('AI_TIMEOUT', 'The AI service took too long to respond. Please try again', 504, true);
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return new AiServiceError('AI_UNAVAILABLE', 'Could not reach the AI service. Please try again later', 503, true);
  }
  if (err instanceof OpenAI.RateLimitError) {
    // 429 covers both "too many requests" and "quota exceeded".
    return new AiServiceError('AI_RATE_LIMITED', 'The AI service is busy or the usage quota was reached. Please try again later', 429, true);
  }
  if (err instanceof OpenAI.AuthenticationError || err instanceof OpenAI.PermissionDeniedError) {
    return new AiServiceError('AI_AUTH_FAILED', 'The server could not authenticate with the AI service. Ask an administrator to check the API key', 503, false);
  }
  if (err instanceof OpenAI.NotFoundError || err instanceof OpenAI.BadRequestError) {
    return new AiServiceError('AI_BAD_REQUEST', 'The AI service rejected the request. Ask an administrator to check OPENAI_MODEL', 502, false);
  }
  if (err instanceof OpenAI.APIError && err.status >= 500) {
    return new AiServiceError('AI_UNAVAILABLE', 'The AI service had an internal error. Please try again later', 503, true);
  }
  return new AiServiceError('AI_ERROR', 'The AI request failed unexpectedly. Please try again', 502, true);
}

// ---------- Structured request ----------

/**
 * Sends one request and returns validated JSON.
 *
 * @param {object}   options
 * @param {string}   options.instructions  system-level rules for the model
 * @param {string}   options.input         the data to analyse
 * @param {string}   options.schemaName    name for the JSON Schema
 * @param {object}   options.jsonSchema    JSON Schema the model's answer MUST follow (strict mode)
 * @param {import('zod').ZodTypeAny} options.zodSchema  second, stricter check of the parsed answer
 * @returns {Promise<{ data: any, model: string, usage: { inputTokens: number, outputTokens: number, totalTokens: number } }>}
 */
export async function requestStructuredOutput({ instructions, input, schemaName, jsonSchema, zodSchema }) {
  let response;
  try {
    response = await getClient().responses.create({
      model: openaiConfig.model,
      instructions,
      input,
      max_output_tokens: openaiConfig.maxOutputTokens,
      ...(openaiConfig.reasoningEffort && { reasoning: { effort: openaiConfig.reasoningEffort } }),
      text: {
        format: { type: 'json_schema', name: schemaName, schema: jsonSchema, strict: true },
      },
      store: false, // don't keep the documents on OpenAI's side for later retrieval
    });
  } catch (err) {
    throw toAiServiceError(err);
  }

  if (response.status === 'incomplete') {
    const reason = response.incomplete_details?.reason;
    throw new AiServiceError(
      'AI_INCOMPLETE',
      reason === 'max_output_tokens'
        ? 'The AI answer was cut off (output token limit reached). Try again or raise OPENAI_MAX_OUTPUT_TOKENS'
        : 'The AI answer was incomplete. Please try again',
      502,
      true,
    );
  }

  const refusal = response.output
    ?.flatMap((item) => item.content ?? [])
    .find((part) => part.type === 'refusal');
  if (refusal) {
    throw new AiServiceError('AI_REFUSED', 'The AI declined to analyse these documents', 502, false);
  }

  let parsed;
  try {
    parsed = JSON.parse(response.output_text);
  } catch {
    throw new AiServiceError('AI_INVALID_OUTPUT', 'The AI returned a response that is not valid JSON. Please try again', 502, true);
  }

  const result = zodSchema.safeParse(parsed);
  if (!result.success) {
    const where = result.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    throw new AiServiceError('AI_INVALID_OUTPUT', `The AI response did not match the expected format (${where}). Please try again`, 502, true);
  }

  const usage = response.usage ?? {};
  return {
    data: result.data,
    model: response.model || openaiConfig.model,
    usage: {
      inputTokens: usage.input_tokens ?? 0,
      outputTokens: usage.output_tokens ?? 0,
      totalTokens: usage.total_tokens ?? (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
    },
  };
}
