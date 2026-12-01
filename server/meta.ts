// Meta tag Open Graph untuk halaman utama: dipakai WhatsApp/Telegram/Facebook saat link dibagikan.
// Crawler tidak menjalankan JavaScript, jadi tag disisipkan server-side ke index.html.
import type { Request } from 'express';
import { env } from './env.js';

export interface MetaBranding {
  appName: string;
  appSubtitle: string;
  metaTitle: string;
  metaDescription: string;
  metaImageUrl: string;
  metaImageWidth: number;
  metaImageHeight: number;
}

export const META_DEFAULT = {
  metaTitle: 'System Approval H2 Bintang Motor',
  metaDescription: 'Approval terpadu operasional bengkel Bintang Motor',
  metaImageUrl: '',
  metaImageWidth: 0,
  metaImageHeight: 0,
};

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** URL dasar absolut (crawler butuh og:image & og:url lengkap dengan domain). */
export function baseUrl(req?: Request) {
  const fromEnv = process.env.APP_URL ? env.APP_URL.replace(/\/+$/, '') : '';
  if (fromEnv) return fromEnv;
  return req ? `${req.protocol}://${req.get('host')}` : env.APP_URL.replace(/\/+$/, '');
}

export function injectMeta(html: string, b: MetaBranding, base: string, path = '/') {
  const title = b.metaTitle || META_DEFAULT.metaTitle;
  const desc = b.metaDescription || META_DEFAULT.metaDescription;
  const custom = !!b.metaImageUrl;
  const img = `${base}${b.metaImageUrl || '/icons/icon-512.png'}`;
  const w = custom ? b.metaImageWidth : 512;
  const h = custom ? b.metaImageHeight : 512;
  const wide = w > 0 && h > 0 && w / h >= 1.4;
  const tags = [
    `<meta name="description" content="${esc(desc)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(b.appName || title)}" />`,
    `<meta property="og:locale" content="id_ID" />`,
    `<meta property="og:url" content="${esc(base + path)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:image" content="${esc(img)}" />`,
    img.startsWith('https://') ? `<meta property="og:image:secure_url" content="${esc(img)}" />` : '',
    w > 0 && h > 0 ? `<meta property="og:image:width" content="${w}" />\n    <meta property="og:image:height" content="${h}" />` : '',
    `<meta property="og:image:alt" content="${esc(title)}" />`,
    `<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(desc)}" />`,
    `<meta name="twitter:image" content="${esc(img)}" />`,
  ].filter(Boolean);
  return html
    .replace(/\s*<meta\s+name="description"[^>]*>/i, '')
    // tag diletakkan di awal <head> (sebelum script) agar terbaca crawler yang hanya membaca sebagian halaman
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>\n    ${tags.join('\n    ')}`);
}
