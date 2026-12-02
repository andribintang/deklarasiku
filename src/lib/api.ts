import { compressIfImage } from './image';
import axios from 'axios';

export const TOKEN_KEY = 'bm_token';

export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err?.response?.status === 401 && !String(err.config?.url).includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      if (!location.pathname.startsWith('/login')) location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export const errMsg = (e: any) => e?.response?.data?.error || e?.message || 'Terjadi kesalahan';

/** Unggah lampiran: foto dikompres otomatis < 150 KB, PDF dikirim apa adanya. */
export async function uploadAttachment(file: File): Promise<string> {
  return uploadFile(await compressIfImage(file));
}

export async function uploadFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api.post('/upload', fd);
  return r.data.url;
}
