// Entry point: Express API + frontend (Vite middleware saat dev, file statis saat produksi) + worker WA.
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import helmet from 'helmet';
import { env } from './env.js';
import { HttpError, userFromToken } from './auth.js';
import { getSetting } from './db.js';
import { FILE_COOKIE, readCookie, SAFE_UPLOAD_EXT } from './security.js';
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
const prod = env.NODE_ENV === 'production';
// Header keamanan browser. CSP hanya di produksi (server dev Vite memakai skrip inline untuk hot reload).
app.use(
  helmet({
    contentSecurityPolicy: prod
      ? {
          useDefaults: false,
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            fontSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
            mediaSrc: ["'self'", 'blob:'],
            workerSrc: ["'self'"],
            manifestSrc: ["'self'"],
            frameSrc: ["'self'", 'blob:'],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'self'"],
            upgradeInsecureRequests: [],
          },
        }
      : false,
    strictTransportSecurity: prod ? { maxAge: 31536000, includeSubDomains: false } : false,
    frameguard: { action: 'sameorigin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(express.json({ limit: '5mb' }));

app.use('/api/wa-webhook', waWebhookRouter);
// ------------------------------------------------------------------ file unggahan (/uploads)
// Gambar tampilan aplikasi (ikon, favicon, latar login, gambar share, logo perusahaan) tetap publik.
// File lain (KTP, lampiran, nota) hanya bisa dibuka user yang sedang login (cookie sesi khusus /uploads).
let publicFiles: { at: number; set: Set<string> } | null = null;
async function publicUploads() {
  if (publicFiles && Date.now() - publicFiles.at < 60_000) return publicFiles.set;
  const b: any = await getBranding().catch(() => BRANDING_DEFAULT);
  const c: any = await getSetting('company', {} as any).catch(() => ({}));
  const urls = [b.iconUrl, b.faviconUrl, b.loginBgImageUrl, b.metaImageUrl, c.logoUrl].filter((u) => typeof u === 'string' && u.startsWith('/uploads/'));
  publicFiles = { at: Date.now(), set: new Set(urls.map((u: string) => u.slice('/uploads'.length))) };
  return publicFiles.set;
}
app.use('/uploads', async (req, res, next) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
    if ((await publicUploads()).has(req.path)) {
      res.locals.publicFile = true;
      return next();
    }
    const h = req.headers.authorization || '';
    await userFromToken(h.startsWith('Bearer ') ? h.slice(7) : readCookie(req, FILE_COOKIE));
    next();
  } catch (e: any) {
    res.status(e?.status === 401 ? 401 : 403).type('text').send('Silakan login untuk membuka file ini');
  }
});
app.use(
  '/uploads',
  express.static(path.resolve(env.UPLOAD_DIR), {
    index: false,
    dotfiles: 'deny',
    setHeaders: (res, file) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', res.locals.publicFile ? 'public, max-age=604800' : 'private, max-age=3600');
      if (!SAFE_UPLOAD_EXT.test(file)) {
        // File lama dengan jenis lain (mis. .html/.svg) tidak boleh tampil sebagai halaman: paksa unduh & kunci
        res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      } else if (file.toLowerCase().endsWith('.pdf')) {
        // CSP halaman aplikasi bisa menghalangi penampil PDF bawaan browser
        res.removeHeader('Content-Security-Policy');
      } else {
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      }
    },
  }),
);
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
