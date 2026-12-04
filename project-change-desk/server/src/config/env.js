// Loads variables from server/.env into process.env, then exposes them
// through ONE config object. The rest of the app imports `env` from here
// instead of reading process.env directly, so all settings live in one place.
import 'dotenv/config';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  // "http://a.com, https://b.com/" -> ["http://a.com", "https://b.com"]
  // Browsers send the Origin header WITHOUT a trailing slash, so trailing
  // slashes are removed here; otherwise "https://app.vercel.app/" never matches.
  clientUrls: (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  // MongoDB Atlas connection string (contains credentials — keep it in .env only).
  mongodbUri: process.env.MONGODB_URI || '',
  // Shared password for the seeded demo accounts (used only by `npm run seed`).
  demoPassword: process.env.DEMO_PASSWORD || '',
  // Secret used to sign login tokens (JWTs). Checked at startup in config/jwt.js.
  jwtSecret: process.env.JWT_SECRET || '',
  // How long a login token stays valid, e.g. "1h", "30m", "1d".
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
  // Largest document upload accepted, in megabytes (checked in config/upload.js).
  maxUploadSizeMb: Number(process.env.MAX_UPLOAD_SIZE_MB) || 5,
  // OpenAI (AI comparison). Checked in config/openai.js. The key never leaves the server.
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
  openaiTimeoutMs: Number(process.env.OPENAI_TIMEOUT_MS) || 60_000,
  openaiMaxOutputTokens: Number(process.env.OPENAI_MAX_OUTPUT_TOKENS) || 4_000,
  openaiMaxRetries: process.env.OPENAI_MAX_RETRIES === undefined ? 1 : Number(process.env.OPENAI_MAX_RETRIES),
  openaiReasoningEffort: process.env.OPENAI_REASONING_EFFORT || '',
  openaiMaxInputChars: Number(process.env.OPENAI_MAX_INPUT_CHARS) || 60_000,
};

export const isProduction = env.nodeEnv === 'production';
