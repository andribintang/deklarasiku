import { useEffect, useState, type ReactNode } from 'react';
import { ImageUp, RotateCcw } from 'lucide-react';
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
