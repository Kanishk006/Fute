// Controllers hold the logic for a route: read the request, send the response.
import { env } from '../config/env.js';

export function getHealth(req, res) {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'project-change-desk-api',
    environment: env.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
