import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';

export interface Branding {
  appName: string;
  appSubtitle: string;
  /** Ikon kotak di header sidebar (kosong = ikon teks "BM"). */
  iconUrl: string;
  /** Ikon tab browser (kosong = /favicon.svg bawaan). */
  faviconUrl: string;
  /** Meta Open Graph: judul, deskripsi & gambar saat link dibagikan (WhatsApp, Telegram, Facebook). */
  metaTitle: string;
  metaDescription: string;
  metaImageUrl: string;
  metaImageWidth: number;
  metaImageHeight: number;
}
export const BRANDING_DEFAULT: Branding = {
  appName: 'Bintang Motor',
  appSubtitle: 'System Approval H2',
  iconUrl: '',
  faviconUrl: '',
  metaTitle: 'System Approval H2 Bintang Motor',
  metaDescription: 'Approval terpadu operasional bengkel Bintang Motor',
  metaImageUrl: '',
  metaImageWidth: 0,
  metaImageHeight: 0,
};

const Ctx = createContext<{ branding: Branding; reload: () => Promise<void>; apply: (b: Branding) => void }>({
  branding: BRANDING_DEFAULT,
  reload: async () => {},
  apply: () => {},
});

function setFavicon(href: string) {
  for (const rel of ['icon', 'apple-touch-icon']) {
    let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      document.head.appendChild(el);
    }
    // ganti elemen agar browser benar-benar memuat ulang ikon tab
    const fresh = el.cloneNode() as HTMLLinkElement;
    fresh.href = href;
    el.replaceWith(fresh);
  }
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<Branding>(BRANDING_DEFAULT);
  const apply = useCallback((b: Branding) => {
    setBranding(b);
    setFavicon(b.faviconUrl || '/favicon.svg');
  }, []);
  const reload = useCallback(async () => {
    try {
      const r = await api.get('/public/bootstrap');
      apply({ ...BRANDING_DEFAULT, ...(r.data.branding || {}) });
    } catch {
      /* tetap pakai bawaan */
    }
  }, [apply]);
  useEffect(() => {
    reload();
  }, [reload]);
  return <Ctx.Provider value={{ branding, reload, apply }}>{children}</Ctx.Provider>;
}
export const useBranding = () => useContext(Ctx);

/** Ikon aplikasi: gambar unggahan Super Admin, atau kotak "BM" bawaan. */
export function AppIcon({ className = 'h-9 w-9', textClass = 'text-sm' }: { className?: string; textClass?: string }) {
  const { branding } = useBranding();
  if (branding.iconUrl) return <img src={branding.iconUrl} alt="" className={`${className} shrink-0 rounded-lg object-contain`} />;
  return <div className={`${className} ${textClass} flex shrink-0 items-center justify-center rounded-lg bg-brand-700 font-black text-white`}>BM</div>;
}
