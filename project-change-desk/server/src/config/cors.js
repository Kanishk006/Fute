// CORS = which websites (origins) are allowed to call this API from a browser.
// Only the frontend URL(s) listed in CLIENT_URL are allowed.
import { env } from './env.js';
import { ApiError } from '../utils/ApiError.js';

export const corsOptions = {
  origin(origin, callback) {
    // `origin` is undefined for non-browser tools (curl, Postman) — allow those.
    if (!origin || env.clientUrls.includes(origin)) {
      return callback(null, true);
    }
    // Logged so a misconfigured CLIENT_URL is easy to spot in the host's logs.
    console.warn(`CORS: blocked origin ${origin}. Allowed (CLIENT_URL): ${env.clientUrls.join(', ')}`);
    return callback(new ApiError(403, `Origin ${origin} is not allowed by CORS`));
  },
  credentials: true, // lets the browser send cookies/auth headers later
};
