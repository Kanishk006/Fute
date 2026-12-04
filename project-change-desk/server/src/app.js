// Builds and configures the Express app (middleware + routes), but does NOT
// start listening. Keeping this separate from server.js makes the app easy to
// test later (tests can import `app` without opening a real port).
import express from 'express';
import cors from 'cors';
import { corsOptions } from './config/cors.js';
import apiRoutes from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

// 1. Global middleware — runs for every request, in this order.
app.use(cors(corsOptions)); // allow the React app to call us
app.use(express.json({ limit: '1mb' })); // parse JSON request bodies into req.body
app.use(express.urlencoded({ extended: true })); // parse HTML form bodies

// 2. Routes — everything lives under /api
app.use('/api', apiRoutes);

// 3. Fallbacks — must come AFTER the routes
app.use(notFound); // no route matched -> 404
app.use(errorHandler); // any error -> consistent JSON response

export default app;
