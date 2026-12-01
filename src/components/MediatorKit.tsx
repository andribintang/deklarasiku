// Komponen khusus form Fee Mediator: pencarian mediator per cabang, unggah KTP/SIM (dikompres
// maks 80 KB), registrasi mediator baru, dan modal konflik duplikasi invoice.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BadgeCheck, Eye, IdCard, Loader2, Lock, Plus, Search, UploadCloud, UserPlus } from 'lucide-react';
import { api, errMsg, uploadFile } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { Button, Modal, StatusBadge, useToast } from './ui';
import { clearLookupCache } from './FieldInput';

export type Row = Record<string, any>;
export const KTP_MAX_BYTES = 80 * 1024;

/** Kompres gambar ke JPEG hingga ukurannya <= maxBytes (resolusi & kualitas diturunkan bertahap). */
export async function compressImage(file: File, maxBytes = KTP_MAX_BYTES): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('File harus berupa foto (JPG/PNG/WEBP)');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Gambar tidak dapat dibaca'));
      i.src = url;
    });
    let scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (let pass = 0; pass < 12; pass++) {
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const qty of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qty));
        if (blob && blob.size <= maxBytes) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.8;
    }
    throw new Error(`Foto tidak dapat dikompres hingga ${Math.round(maxBytes / 1024)} KB`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pemilih foto KTP/SIM: kompres otomatis lalu unggah, mengembalikan URL. */
function KtpPicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const small = await compressImage(f);
      setSize(small.size);
      onChange(await uploadFile(small));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className={cn('flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed p-3 transition', value ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-900/10' : 'border-slate-300 bg-slate-50 hover:border-brand-300 dark:border-slate-700 dark:bg-slate-800/40')}>
      {value ? <img src={value} alt="KTP" className="h-16 w-24 rounded-lg object-cover" /> : <div className="flex h-16 w-24 items-center justify-center rounded-lg bg-white dark:bg-slate-900">{busy ? <Loader2 className="h-6 w-6 animate-spin text-brand-600" /> : <UploadCloud className="h-6 w-6 text-slate-400" />}</div>}
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium">{busy ? 'Mengompres & mengunggah…' : value ? 'Foto KTP/SIM terunggah' : 'Pilih / ambil foto KTP/SIM'}</div>
        <div className="text-xs text-slate-500">{size ? `Ukuran setelah kompres ${(size / 1024).toFixed(0)} KB` : 'Foto otomatis dikompres maksimal 80 KB'}</div>
      </div>
      <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-900">{value ? 'Ganti' : 'Pilih'}</span>
      <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
    </label>
  );
}

/** Modal unggah KTP/SIM untuk mediator yang sudah terdaftar. */
export function KtpUploadModal({ mediator, onClose, onSaved }: { mediator: Row | null; onClose: () => void; onSaved: (m: Row) => void }) {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setUrl(''), [mediator?.id]);
  const save = async () => {
    if (!mediator || !url) return;
    setBusy(true);
    try {
      await api.put(`/master/mediators/${mediator.id}`, { ktp_url: url });
      clearLookupCache();
      toast.success('Foto KTP/SIM mediator tersimpan');
      onSaved({ ...mediator, ktp_url: url });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={!!mediator}
      onClose={onClose}
      size="sm"
      title={<span className="flex items-center gap-2"><IdCard className="h-5 w-5 text-amber-600" /> Unggah KTP/SIM Mediator</span>}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Nanti</Button>
          <Button onClick={save} disabled={!url || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Simpan KTP</Button>
        </>
      }
    >
      <div className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
        Mediator <b>{mediator?.nama}</b> belum memiliki foto KTP/SIM. Unggah terlebih dahulu agar pengajuan dapat dikirim.
      </div>
      <KtpPicker value={url} onChange={setUrl} />
    </Modal>
  );
}

/** Modal registrasi instan mediator baru di cabang penugasan. */
export function MediatorRegisterModal({
  open,
  initialName,
  cabangId,
  cabangName,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialName: string;
  cabangId: string;
  cabangName?: string;
  onClose: () => void;
  onSaved: (m: Row) => void;
}) {
  const toast = useToast();
  const blank = { nama: '', no_hp: '', alamat: '', rekening_bank: '', rekening_nomor: '', rekening_nama: '', ktp_url: '' };
  const [f, setF] = useState<Row>(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setF({ ...blank, nama: initialName.toUpperCase(), rekening_nama: initialName.toUpperCase() });
      setTried(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const missing = {
    nama: !f.nama.trim(),
    no_hp: String(f.no_hp).replace(/\D/g, '').length < 9,
    alamat: !f.alamat.trim(),
    ktp_url: !f.ktp_url,
  };
  const bad = (k: keyof typeof missing) => tried && missing[k];
  const save = async () => {
    setTried(true);
    if (Object.values(missing).some(Boolean)) return toast.error('Lengkapi Nama, No. HP, Alamat, dan foto KTP/SIM');
    setBusy(true);
    try {
      const body = { ...f, nama: f.nama.trim().toUpperCase(), cabang_id: Number(cabangId) };
      const r = await api.post('/master/mediators', body);
      clearLookupCache();
      toast.success('Mediator baru terdaftar');
      onSaved({ ...body, id: r.data.ids?.[0] });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const input = (k: string, label: string, opts: { req?: boolean; upper?: boolean; ph?: string; tel?: boolean } = {}) => (
    <div>
      <label className="mb-1 block text-sm font-medium">
        {label} {opts.req && <span className="text-red-500">*</span>}
      </label>
      <input
        className={cn('input', bad(k as keyof typeof missing) && '!border-red-400 ring-2 ring-red-100')}
        value={f[k]}
        inputMode={opts.tel ? 'tel' : undefined}
        placeholder={opts.ph}
        onChange={(e) => set(k, opts.upper ? e.target.value.toUpperCase() : e.target.value)}
      />
    </div>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={<span className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-brand-700" /> Registrasi Mediator Baru</span>}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Simpan & Pilih Mediator</Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Mediator didaftarkan di cabang <b className="text-slate-700 dark:text-slate-200">{cabangName || '-'}</b> dan langsung terpilih di form.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {input('nama', 'Nama Mediator', { req: true, upper: true })}
        {input('no_hp', 'No. HP', { req: true, tel: true, ph: '08xxxxxxxxxx' })}
        <div className="sm:col-span-2">{input('alamat', 'Alamat / Instansi', { req: true })}</div>
        {input('rekening_bank', 'Nama Bank (opsional)', { upper: true, ph: 'BCA / BRI / MANDIRI' })}
        {input('rekening_nomor', 'No. Rekening (opsional)')}
        <div className="sm:col-span-2">{input('rekening_nama', 'Atas Nama Rekening (opsional)', { upper: true })}</div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">
            Foto KTP/SIM <span className="text-red-500">*</span>
          </label>
          <div className={cn('rounded-xl', bad('ktp_url') && 'ring-2 ring-red-300')}>
            <KtpPicker value={f.ktp_url} onChange={(u) => set('ktp_url', u)} />
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Modal konflik duplikasi invoice (hasil cek ulang ke database). */
export function DuplicateConflictModal({ conflicts, onClose }: { conflicts: Row[] | null; onClose: () => void }) {
  return (
    <Modal
      open={!!conflicts}
      onClose={onClose}
      size="lg"
      title={<span className="flex items-center gap-2 text-red-700"><AlertTriangle className="h-5 w-5" /> Konflik Duplikasi Invoice</span>}
      footer={<Button onClick={onClose}>Perbaiki Invoice</Button>}
    >
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
        Pengajuan tidak dapat disimpan karena nomor invoice berikut sudah dipakai. Ganti atau hapus baris yang bertanda merah.
      </p>
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800">
            <tr>
              <th className="px-3 py-2">Baris</th>
              <th className="px-3 py-2">No. Invoice</th>
              <th className="px-3 py-2">No. Pengajuan Sebelumnya</th>
              <th className="px-3 py-2">Mediator</th>
              <th className="px-3 py-2">Cabang</th>
              <th className="px-3 py-2">Tanggal</th>
            </tr>
          </thead>
          <tbody>
            {(conflicts || []).map((c, i) => (
              <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2 font-semibold">{c.baris || '-'}</td>
                <td className="px-3 py-2 font-mono font-semibold text-red-700">{c.no_invoice}</td>
                <td className="px-3 py-2">
                  {c.source === 'form' ? (
                    <span className="text-amber-700">Diinput lebih dari 1 baris di form ini</span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono">{c.no_pengajuan}</span>
                      {c.status && <StatusBadge status={c.status} />}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">{c.nama_mediator || '-'}</td>
                <td className="px-3 py-2">{c.cabang_name || '-'}</td>
                <td className="whitespace-nowrap px-3 py-2">{c.tanggal ? formatDate(c.tanggal) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/** Kolom cabang penugasan + pencarian mediator (gerbang pembuka form). */
export function MediatorGate({
  cabangId,
  cabangOptions,
  cabangLocked,
  cabangError,
  onCabangChange,
  options,
  loading,
  selected,
  text,
  onText,
  onPick,
  onRegister,
  onUploadKtp,
  mediatorError,
  docNumber,
}: {
  cabangId: string;
  cabangOptions: Row[];
  cabangLocked: boolean;
  cabangError?: string;
  onCabangChange: (id: string) => void;
  options: Row[];
  loading: boolean;
  selected: Row | null;
  text: string;
  onText: (t: string) => void;
  onPick: (m: Row) => void;
  onRegister: () => void;
  onUploadKtp: () => void;
  mediatorError?: string;
  docNumber: string;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const key = text.trim().toUpperCase();
  const results = useMemo(() => {
    const list = key ? options.filter((m) => String(m.nama || '').toUpperCase().includes(key) || String(m.no_hp || '').includes(key)) : options;
    return list.slice(0, 12);
  }, [options, key]);
  const exact = options.find((m) => String(m.nama || '').trim().toUpperCase() === key);
  const notFound = !!key && !selected && !exact && !loading;
  const cabang = cabangOptions.find((c) => String(c.id) === String(cabangId));
  const choose = (m: Row) => {
    onPick(m);
    setOpen(false);
    setHi(-1);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div data-err={cabangError ? '1' : undefined}>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
            Cabang Penugasan <span className="text-red-500">*</span>
          </label>
          {cabangLocked ? (
            <div className="input flex items-center gap-2 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Lock className="h-3.5 w-3.5 text-slate-400" />
              <span className="truncate">{cabang ? cabang.name : '-'}</span>
            </div>
          ) : (
            <select className={cn('input', cabangError && '!border-red-400 ring-2 ring-red-100')} value={cabangId} onChange={(e) => onCabangChange(e.target.value)}>
              <option value="">- Pilih cabang penugasan -</option>
              {cabangOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {cabangError && <p className="mt-1 text-xs text-red-600">{cabangError}</p>}
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">No. Pengajuan</label>
          <div className="input flex items-center gap-2 bg-slate-50 dark:bg-slate-800">
            {docNumber ? <span className="font-mono text-sm font-semibold">{docNumber}</span> : <span className="text-sm italic text-slate-500">Auto Generated (Unik)</span>}
          </div>
          {!docNumber && <p className="mt-1 text-xs text-slate-400">Dibuat otomatis saat disimpan: INC-{cabang?.code || 'KODE'}-YYYYMMDD-XXXX</p>}
        </div>
      </div>

      <div ref={boxRef} className="relative" data-err={mediatorError ? '1' : undefined}>
        <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
          Nama Mediator <span className="text-red-500">*</span>
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={cn('input pl-8', (notFound || mediatorError) && '!border-red-400 ring-2 ring-red-100', selected && '!border-emerald-400')}
            value={text}
            disabled={!cabangId}
            placeholder={cabangId ? 'Ketik nama mediator…' : 'Pilih cabang penugasan dulu'}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onText(e.target.value.toUpperCase());
              setOpen(true);
              setHi(-1);
            }}
            onBlur={() => {
              if (!selected && exact) onPick(exact);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') return setOpen(false);
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setOpen(true);
                setHi((h) => (e.key === 'ArrowDown' ? Math.min(h + 1, results.length - 1) : Math.max(h - 1, 0)));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const m = results[hi] || exact;
                if (m) choose(m);
              }
            }}
          />
          {loading && <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
        </div>
        {open && cabangId && results.length > 0 && !(selected && text === selected.nama) && (
          <div className="absolute z-40 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white text-sm shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {results.map((m, i) => (
              <button
                type="button"
                key={m.id}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => choose(m)}
                className={cn('flex w-full items-center gap-2 px-3 py-2 text-left', i === hi ? 'bg-brand-50 dark:bg-slate-800' : 'hover:bg-brand-50 dark:hover:bg-slate-800')}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{m.nama}</div>
                  <div className="truncate text-xs text-slate-500">{[m.no_hp, m.alamat].filter(Boolean).join(' • ') || '-'}</div>
                </div>
                {m.ktp_url ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">KTP ✓</span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Tanpa KTP</span>
                )}
              </button>
            ))}
          </div>
        )}
        {mediatorError && !notFound && <p className="mt-1 text-xs text-red-600">{mediatorError}</p>}
        {cabangId && !loading && !options.length && !text && (
          <p className="mt-1 text-xs text-slate-500">Belum ada mediator terdaftar di cabang ini. Ketik nama untuk mendaftarkan.</p>
        )}
      </div>

      {notFound && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Mediator <b>{text}</b> belum terdaftar di cabang {cabang?.name || 'ini'}.
          </span>
          <button type="button" onClick={onRegister} className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">
            <Plus className="h-3.5 w-3.5" /> Registrasi Baru
          </button>
        </div>
      )}

      {selected &&
        (selected.ktp_url ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-900/20 dark:text-emerald-200">
            <BadgeCheck className="h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">KTP Mediator Valid &amp; Terunggah</div>
              <div className="truncate text-xs opacity-80">
                ID #{selected.id} • {selected.nama}
                {selected.rekening_bank ? ` • ${selected.rekening_bank} ${selected.rekening_nomor || ''}` : ''}
              </div>
            </div>
            <a href={selected.ktp_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900">
              <Eye className="h-3.5 w-3.5" /> Lihat KTP
            </a>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
            <IdCard className="h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <b>{selected.nama}</b> belum memiliki foto KTP/SIM. Form terkunci sampai KTP/SIM diunggah.
            </span>
            <button type="button" onClick={onUploadKtp} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">
              <UploadCloud className="h-3.5 w-3.5" /> Unggah KTP/SIM
            </button>
          </div>
        ))}
    </div>
  );
}
