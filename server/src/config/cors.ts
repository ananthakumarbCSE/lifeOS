import cors from 'cors';
import { getEnv } from './environment';

export function createCorsOptions(): cors.CorsOptions {
  const { CLIENT_URL } = getEnv();
  const allowedOrigins = CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean);

  return {
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  };
}
