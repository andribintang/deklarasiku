import { useEffect, useState, type ReactNode } from 'react';
import { ImageUp, RotateCcw, Share2 } from 'lucide-react';
import { api, errMsg, uploadFile } from '../lib/api';
import { cn } from '../lib/utils';
import { BRANDING_DEFAULT, useBranding, type Branding } from '../context/BrandingContext';
import { Button, useToast } from './ui';

/**
 * Ubah gambar menjadi PNG persegi `size`×`size` (gambar di-fit di tengah, latar transparan).
 * Hasilnya kecil & tajam untuk ikon header maupun favicon.
 */
async function toSquarePng(file: File, size: number): Promise<File> {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('Gunakan gambar PNG, JPG, atau WEBP');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Gambar tidak dapat dibaca'));
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('Gagal memproses gambar');
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-${size}.png`, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Gambar preview link: diperkecil maks 1200 px (rasio asli dipertahankan) lalu disimpan JPG
 * agar ringan (WhatsApp mengabaikan gambar yang terlalu besar). Latar transparan diisi putih.
 */
async function toShareImage(file: File): Promise<{ file: File; width: number; height: number }> {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('Gunakan gambar PNG, JPG, atau WEBP');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Gambar tidak dapat dibaca'));
      i.src = url;
    });
    if (img.naturalWidth < 200 || img.naturalHeight < 200) throw new Error('Gambar terlalu kecil, minimal 200×200 px (disarankan 1200×630 px)');
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Gagal memproses gambar');
    return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-share.jpg`, { type: 'image/jpeg' }), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pengaturan meta Open Graph + pratinjau ala gelembung chat WhatsApp. */
function ShareMetaSettings({ b, setB }: { b: Branding; setB: (b: Branding) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = await toShareImage(f);
      const url = await uploadFile(r.file);
      setB({ ...b, metaImageUrl: url, metaImageWidth: r.width, metaImageHeight: r.height });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const img = b.metaImageUrl || '/icons/icon-512.png';
  const wide = b.metaImageUrl ? b.metaImageWidth / Math.max(1, b.metaImageHeight) >= 1.4 : false;
  const host = window.location.host;
  return (
    <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Share2 className="h-4 w-4 text-brand-700" /> Tampilan Saat Link Dibagikan (WhatsApp)
      </div>
      <p className="mb-4 text-xs text-slate-500">
        Gambar, judul, dan deskripsi yang muncul saat link {host} dikirim lewat WhatsApp, Telegram, atau Facebook. Juga menjadi judul tab browser.
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label className="label">Judul Halaman</label>
            <input className="input" maxLength={90} value={b.metaTitle} onChange={(e) => setB({ ...b, metaTitle: e.target.value })} placeholder={BRANDING_DEFAULT.metaTitle} />
            <div className="mt-1 text-right text-[11px] text-slate-400">{b.metaTitle.length}/90 · ideal ≤ 60 karakter</div>
          </div>
          <div>
            <label className="label">Deskripsi</label>
            <textarea className="input min-h-[76px]" maxLength={200} value={b.metaDescription} onChange={(e) => setB({ ...b, metaDescription: e.target.value })} placeholder={BRANDING_DEFAULT.metaDescription} />
            <div className="mt-1 text-right text-[11px] text-slate-400">{b.metaDescription.length}/200 · ideal ≤ 120 karakter</div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="mb-2 text-sm font-semibold">Gambar / Logo</div>
            <p className="mb-3 text-xs text-slate-500">
              Gambar lebar 1200×630 px tampil besar di atas pesan; logo persegi tampil sebagai gambar kecil di samping judul. Otomatis diperkecil & disimpan JPG agar ringan. Tanpa gambar, dipakai ikon aplikasi bawaan.
            </p>
            <div className="flex flex-wrap gap-2">
              <label className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800', busy && 'pointer-events-none opacity-60')}>
                <ImageUp className="h-4 w-4" /> {busy ? 'Memproses...' : b.metaImageUrl ? 'Ganti Gambar' : 'Unggah Gambar'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {b.metaImageUrl && (
                <Button size="sm" variant="ghost" onClick={() => setB({ ...b, metaImageUrl: '', metaImageWidth: 0, metaImageHeight: 0 })}>
                  <RotateCcw className="h-4 w-4" /> Pakai bawaan
                </Button>
              )}
              {b.metaImageUrl && <span className="self-center text-xs text-slate-400">{b.metaImageWidth}×{b.metaImageHeight} px</span>}
            </div>
          </div>
        </div>
        <div>
          <div className="label">Pratinjau di WhatsApp</div>
          <div className="rounded-xl bg-[#efeae2] p-4 dark:bg-[#0b141a]">
            <div className="ml-auto max-w-[340px] rounded-lg rounded-tr-none bg-[#d9fdd3] p-1 text-[13px] shadow-sm dark:bg-[#005c4b]">
              <div className="overflow-hidden rounded-md bg-black/5 dark:bg-black/20">
                {wide && <img src={img} alt="" className="aspect-[1.91/1] w-full bg-white object-cover" />}
                <div className="flex gap-2 p-2">
                  {!wide && <img src={img} alt="" className="h-16 w-16 shrink-0 rounded bg-white object-contain" />}
                  <div className="min-w-0">
                    <div className="line-clamp-2 font-semibold text-slate-900 dark:text-white">{b.metaTitle || BRANDING_DEFAULT.metaTitle}</div>
                    <div className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{b.metaDescription || BRANDING_DEFAULT.metaDescription}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{host}</div>
                  </div>
                </div>
              </div>
              <div className="px-1.5 pb-0.5 pt-1 text-[#027eb5] underline dark:text-[#53bdeb]">https://{host}</div>
              <div className="px-1.5 text-right text-[10px] text-slate-500 dark:text-slate-300">14.03 ✓✓</div>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            WhatsApp menyimpan pratinjau lama untuk link yang pernah dikirim. Untuk mengecek perubahan, kirim link dengan tambahan seperti <span className="font-mono">{host}/?v=2</span>.
          </p>
        </div>
      </div>
    </div>
  );
}

function IconPicker({
  label,
  hint,
  value,
  size,
  fallback,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  size: number;
  fallback: ReactNode;
  onChange: (url: string) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      onChange(await uploadFile(await toSquarePng(f, size)));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="mb-3 text-sm font-semibold">{label}</div>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px] dark:border-slate-600 dark:bg-[repeating-conic-gradient(#1e293b_0_25%,#0f172a_0_50%)]">
          {value ? <img src={value} alt="" className="h-12 w-12 object-contain" /> : fallback}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs text-slate-500">{hint}</p>
          <div className="flex flex-wrap gap-2">
            <label className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800', busy && 'pointer-events-none opacity-60')}>
              <ImageUp className="h-4 w-4" /> {busy ? 'Memproses...' : value ? 'Ganti' : 'Unggah'}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {value && (
              <Button size="sm" variant="ghost" onClick={() => onChange('')}>
                <RotateCcw className="h-4 w-4" /> Pakai bawaan
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Kartu "Tampilan Aplikasi" di halaman Pengaturan — hanya Super Admin. */
export default function BrandingSettings() {
  const toast = useToast();
  const { apply } = useBranding();
  const [b, setB] = useState<Branding>(BRANDING_DEFAULT);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/settings/branding').then((r) => setB({ ...BRANDING_DEFAULT, ...r.data })).catch(() => {});
  }, []);
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/settings/branding', b);
      apply(b);
      toast.success('Tampilan aplikasi diperbarui');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const bm = (cls: string) => <div className={cn('flex items-center justify-center rounded-lg bg-brand-700 font-black text-white', cls)}>BM</div>;
  return (
    <div className="card p-5">
      <h3 className="font-semibold">Tampilan Aplikasi</h3>
      <p className="mb-4 text-xs text-slate-500">Ikon di header menu dan ikon tab browser (favicon). Gambar otomatis dirapikan menjadi persegi PNG; disarankan logo dengan latar transparan.</p>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <IconPicker label="Ikon Header" hint="Tampil di pojok kiri atas menu & halaman login. Disimpan 256×256 px." value={b.iconUrl} size={256} fallback={bm('h-12 w-12 text-base')} onChange={(v) => setB({ ...b, iconUrl: v })} />
        <IconPicker label="Favicon (ikon tab browser)" hint="Tampil di tab browser & saat disimpan ke layar utama HP. Disimpan 128×128 px." value={b.faviconUrl} size={128} fallback={<img src="/favicon.svg" alt="" className="h-10 w-10" />} onChange={(v) => setB({ ...b, faviconUrl: v })} />
        <div>
          <label className="label">Nama di Header</label>
          <input className="input" maxLength={60} value={b.appName} onChange={(e) => setB({ ...b, appName: e.target.value })} />
        </div>
        <div>
          <label className="label">Sub Judul</label>
          <input className="input" maxLength={80} value={b.appSubtitle} onChange={(e) => setB({ ...b, appSubtitle: e.target.value })} />
        </div>
      </div>
      <ShareMetaSettings b={b} setB={setB} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button loading={busy} onClick={save}>Simpan Tampilan</Button>
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-700">
          Pratinjau:
          {b.iconUrl ? <img src={b.iconUrl} alt="" className="h-7 w-7 rounded-md object-contain" /> : bm('h-7 w-7 text-[10px]')}
          <span className="font-semibold text-slate-800 dark:text-slate-100">{b.appName || BRANDING_DEFAULT.appName}</span>
          {b.appSubtitle && <span>· {b.appSubtitle}</span>}
        </div>
      </div>
    </div>
  );
}
