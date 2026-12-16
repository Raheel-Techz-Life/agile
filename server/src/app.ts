import express, { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import cors from 'cors';
import { ZodError } from 'zod';
import { config } from './config/index.js';
import { router } from './routes/index.js';
import { HttpError } from './services/auctions.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY); // needed for correct rate limiting behind a reverse proxy
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/v1', router);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err instanceof ZodError) return res.status(400).json({ error: 'Invalid input.', details: err.issues.map(i => `${i.path.join('.')}: ${i.message}`) });
    console.error('Unhandled error:', (err as Error).message);
    res.status(500).json({ error: 'Internal server error.' });
  });
  return app;
}
