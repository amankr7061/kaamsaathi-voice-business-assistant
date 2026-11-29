import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, isAiConfigured } from './config/env.js';
import { SUPPORTED_LANGUAGES } from './config/languages.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { requireAuth } from './middleware/requireAuth.js';
import { HttpError } from './utils/http.js';
import authRoutes from './routes/authRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import ledgerRoutes from './routes/ledgerRoutes.js';
import productRoutes from './routes/productRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import reminderRoutes from './routes/reminderRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import assistantRoutes from './routes/assistantRoutes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: config.corsOrigins.includes('*') ? true : config.corsOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', createRateLimiter({ windowMs: 60_000, maxRequests: 240 }));

  // Public health & auth routes (zero shop/customer data exposed)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'kaamsaathi-api',
      authRequired: true,
      aiConfigured: isAiConfigured(),
      supportedLanguages: SUPPORTED_LANGUAGES.map((l) => l.code),
      time: new Date().toISOString(),
    });
  });

  app.get('/api/languages', (_req, res) => {
    res.json(SUPPORTED_LANGUAGES);
  });

  app.use('/api', authRoutes);

  // Every business & database route below requires a valid server-side session
  app.use('/api', requireAuth);
  app.use('/api', dashboardRoutes);
  app.use('/api', customerRoutes);
  app.use('/api', ledgerRoutes);
  app.use('/api', productRoutes);
  app.use('/api', transactionRoutes);
  app.use('/api', reminderRoutes);
  app.use('/api', settingsRoutes);
  app.use('/api', assistantRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Unknown API route' } });
  });

  const here = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(here, '../../frontend/dist');
  const indexHtml = path.join(frontendDist, 'index.html');

  if (fs.existsSync(indexHtml)) {
    app.use(
      express.static(frontendDist, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );

    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, fields: err.fields },
      });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON' } });
      return;
    }
    console.error(err);
    res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on the server' } });
  });

  return app;
}
