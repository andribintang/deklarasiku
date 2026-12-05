// Entry point: Express API + frontend (Vite middleware saat dev, file statis saat produksi) + worker WA.
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { env } from './env.js';
import { HttpError } from './auth.js';
import { router as authRouter } from './routes/auth.js';
import { BRANDING_DEFAULT, getBranding, router as adminRouter } from './routes/admin.js';
import { baseUrl, injectMeta } from './meta.js';
import { router as mastersRouter } from './routes/masters.js';
import { router as mediatorsRouter } from './routes/mediators.js';
import { router as txRouter } from './routes/transactions.js';
import { router as reportsRouter } from './routes/reports.js';
import { router as waWebhookRouter } from './routes/waWebhook.js';
import { startWAWorker } from './wa.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

app.use('/uploads', express.static(path.resolve(env.UPLOAD_DIR), { maxAge: '7d' }));
app.use('/api/wa-webhook', waWebhookRouter);
app.use('/api/auth', authRouter);
app.use('/api/master', mastersRouter);
app.use('/api/mediators', mediatorsRouter);
app.use('/api/tx', txRouter);
app.use('/api/reports', reportsRouter);
app.use('/api', adminRouter);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Endpoint tidak ditemukan')));

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : err?.status || 500;
  if (status >= 500) console.error(`[${req.method} ${req.path}]`, err);
  res.status(status).json({ error: status >= 500 && env.NODE_ENV === 'production' ? 'Terjadi kesalahan server' : err.message, ...(err instanceof HttpError && err.data ? err.data : {}) });
});

async function frontend() {
  if (env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
      plugins: [
        {
          name: 'og-meta',
          transformIndexHtml: { order: 'post', handler: async (html, ctx) => injectMeta(html, await getBranding(), baseUrl(), ctx.originalUrl || '/') },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve('dist');
    if (!fs.existsSync(dist)) console.warn('Folder dist/ belum ada. Jalankan: npm run build');
    app.use(
      express.static(dist, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, file) => {
          // Service worker & manifest harus selalu dicek ulang agar update aplikasi langsung terpasang di HP
          if (/(sw\.js|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
          if (file.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
          if (/[\\/]assets[\\/]/.test(file)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    // index.html disajikan dengan meta Open Graph dari Pengaturan > Tampilan Aplikasi (untuk preview link WhatsApp)
    let shell = '';
    app.get('*', async (req, res, next) => {
      try {
        shell ||= fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
        const b = await getBranding().catch(() => BRANDING_DEFAULT); // DB bermasalah → tetap pakai meta bawaan
        const html = injectMeta(shell, b, baseUrl(req), req.path);
        res.set('Cache-Control', 'no-cache').type('html').send(html);
      } catch (e) {
        if (shell) return res.type('html').send(shell);
        next(e);
      }
    });
  }
}

await frontend();
app.listen(env.PORT, () => {
  console.log(`System Approval Bintang Motor berjalan di http://localhost:${env.PORT} (${env.NODE_ENV})`);
  startWAWorker();
});
