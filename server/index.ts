import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';
import { getDb } from './db/adapter.js';
import { initializeSchema } from './db/schema.js';
import { requireAuth } from './auth/middleware.js';
import { realtimeHub } from './realtime/ws.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import vehicleRoutes from './routes/vehicles.js';
import serviceRoutes from './routes/services.js';
import invoiceRoutes from './routes/invoices.js';
import paymentRoutes from './routes/payments.js';
import staffRoutes from './routes/staff.js';
import settingsRoutes from './routes/settings.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import searchRoutes from './routes/search.js';
import mediaRoutes from './routes/media.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Optional CORS for Capacitor native wrapper or split origin
  if (config.corsOrigins.length > 0) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && config.corsOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
      if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
      }
      next();
    });
  }

  app.use(cookieParser());
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Prevent browser/SW caching of authenticated JSON APIs
  app.use('/api', (req, res, next) => {
    if (!req.path.startsWith('/media/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'lokesh-motors-api', timestamp: new Date().toISOString() });
  });

  // Public auth status, login, setup (locked after admin exists), reset, and media assets
  app.use('/api/auth', authRoutes);
  app.use('/api/media', mediaRoutes);

  // Protected business APIs
  app.use('/api/dashboard', requireAuth, dashboardRoutes);
  app.use('/api/customers', requireAuth, customerRoutes);
  app.use('/api/vehicles', requireAuth, vehicleRoutes);
  app.use('/api/services', requireAuth, serviceRoutes);
  app.use('/api/invoices', requireAuth, invoiceRoutes);
  app.use('/api/payments', requireAuth, paymentRoutes);
  app.use('/api/staff', requireAuth, staffRoutes);
  app.use('/api/settings', requireAuth, settingsRoutes);
  app.use('/api/reports', requireAuth, reportRoutes);
  app.use('/api/search', requireAuth, searchRoutes);

  // Unknown API endpoints return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built React PWA static bundle in production (or whenever client/dist exists)
  const clientDistDir = path.resolve(config.rootDir, 'client', 'dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(
      express.static(clientDistDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status || 500;
    const message =
      status < 500
        ? (err as Error).message
        : config.isProd
          ? 'An unexpected server error occurred'
          : (err as Error).message || 'Internal server error';
    if (status >= 500) {
      console.error('[Server Error]', err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}

export async function startServer(port = config.port) {
  const db = getDb();
  await initializeSchema(db);

  const app = createApp();
  const server = http.createServer(app);
  realtimeHub.attach(server);

  await new Promise<void>((resolve) => {
    server.listen(port, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return { server, app, port: actualPort, db };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer()
    .then(({ port, db }) => {
      console.log(`Lokesh Motors server running on http://localhost:${port} (DB: ${db.dialect})`);
    })
    .catch((err) => {
      console.error('Failed to start Lokesh Motors server:', err);
      process.exit(1);
    });
}
