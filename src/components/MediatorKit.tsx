// Komponen khusus form Fee Mediator: pencarian mediator per cabang, unggah KTP/SIM (dikompres
// maks 80 KB), registrasi mediator baru, dan modal konflik duplikasi invoice.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BadgeCheck, Eye, IdCard, Loader2, Lock, Plus, Search, UploadCloud, UserPlus, X, ZoomIn } from 'lucide-react';
import { api, errMsg, uploadFile } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import { Button, Modal, StatusBadge, useToast } from './ui';
import { clearLookupCache } from './FieldInput';
import { compressImage } from '../lib/image';
import { AttachmentLink } from './Lightbox';

export type Row = Record<string, any>;
export const KTP_MAX_BYTES = 80 * 1024;

export { compressImage };

/** Batas ukuran file asli sebelum dikompres */
const KTP_INPUT_MAX = 10 * 1024 * 1024;

/** Pratinjau gambar layar penuh (klik di luar / Esc untuk menutup). */
export function ImageZoom({ src, onClose, title = 'Foto KTP/SIM' }: { src: string | null; onClose: () => void; title?: string }) {
  useEffect(() => {
    if (!src) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div className="anim-fade fixed inset-0 z-[70] flex flex-col bg-black/90 p-3 sm:p-6" onMouseDown={onClose} role="dialog" aria-modal="true">
      <div className="flex items-center justify-between pb-3 text-white">
        <span className="text-sm font-semibold">{title}</span>
        <div className="flex items-center gap-1">
          <a href={src} target="_blank" rel="noreferrer" onMouseDown={(e) => e.stopPropagation()} className="rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-white/10">Buka di tab baru</a>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Tutup"><X className="h-5 w-5" /></button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <img src={src} alt={title} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onMouseDown={(e) => e.stopPropagation()} />
      </div>
    </div>
  );
}

/** Pemilih foto KTP/SIM: kompres otomatis (maks 80 KB) lalu unggah, mengembalikan URL. Ada zoom & hapus. */
export function KtpPicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const [zoom, setZoom] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(jpe?g|png|webp)$/i.test(f.type)) return toast.error('Format foto harus JPG, PNG, atau WebP');
    if (f.size > KTP_INPUT_MAX) return toast.error('Ukuran foto maksimal 10 MB');
    setBusy(true);
    try {
      const small = await compressImage(f, KTP_MAX_BYTES);
      setSize(small.size);
      onChange(await uploadFile(small));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  return (
    <div className={cn('flex items-center gap-3 rounded-xl border-2 border-dashed p-3 transition', value ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-900/10' : 'border-slate-300 bg-slate-50 hover:border-brand-300 dark:border-slate-700 dark:bg-slate-800/40')}>
      {value ? (
        <button type="button" onClick={() => setZoom(true)} className="group relative shrink-0" title="Perbesar">
          <img src={value} alt="KTP" className="h-16 w-24 rounded-lg object-cover" />
          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/0 text-white opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100"><ZoomIn className="h-5 w-5" /></span>
        </button>
      ) : (
        <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-slate-900">{busy ? <Loader2 className="h-6 w-6 animate-spin text-brand-600" /> : <UploadCloud className="h-6 w-6 text-slate-400" />}</div>
      )}
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium">{busy ? 'Mengompres & mengunggah…' : value ? 'Foto KTP/SIM terunggah' : 'Pilih / ambil foto KTP/SIM'}</div>
        <div className="text-xs text-slate-500">{size ? `Ukuran setelah kompres ${(size / 1024).toFixed(0)} KB` : 'JPG/PNG/WebP maks 10 MB, otomatis dikompres maks 80 KB'}</div>
      </div>
      <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
        <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-center text-xs font-medium dark:border-slate-700 dark:bg-slate-900">
          {value ? 'Ganti' : 'Pilih'}
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {value && (
          <button type="button" onClick={() => { onChange(''); setSize(null); }} className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 dark:border-red-900 dark:bg-slate-900">Hapus</button>
        )}
      </div>
      <ImageZoom src={zoom ? value : null} onClose={() => setZoom(false)} />
    </div>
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

/**
 * Form registrasi / edit mediator. Dipakai di halaman Data Mediator dan form Fee Mediator.
 * `cabangOptions` (lebih dari satu) menampilkan pilihan Cabang Penanggung Jawab; jika tidak, cabang tetap `cabangId`.
 * Sebelum menyimpan, No. HP dicek ke mediator lain; bila sudah dipakai, user diminta konfirmasi.
 */
export function MediatorFormModal({
  open,
  mediator,
  initialName = '',
  cabangId,
  cabangName,
  cabangOptions,
  submitLabel,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Data mediator yang diedit; kosong = registrasi baru */
  mediator?: Row | null;
  initialName?: string;
  cabangId?: string | number | null;
  cabangName?: string;
  cabangOptions?: { value: number; label: string }[];
  submitLabel?: string;
  onClose: () => void;
  onSaved: (m: Row) => void;
}) {
  const toast = useToast();
  const editing = !!mediator?.id;
  const blank = { nama: '', no_hp: '', alamat: '', cabang_id: '', rekening_bank: '', rekening_nomor: '', rekening_nama: '', ktp_url: '' };
  const [f, setF] = useState<Row>(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dupes, setDupes] = useState<Row[] | null>(null);
  useEffect(() => {
    if (!open) return;
    if (mediator?.id) {
      const m = mediator;
      setF({ nama: m.nama || '', no_hp: m.no_hp || '', alamat: m.alamat || '', cabang_id: m.cabang_id ? String(m.cabang_id) : '', rekening_bank: m.rekening_bank || '', rekening_nomor: m.rekening_nomor || '', rekening_nama: m.rekening_nama || '', ktp_url: m.ktp_url || '' });
    } else {
      const only = cabangOptions?.length === 1 ? String(cabangOptions[0].value) : '';
      setF({ ...blank, nama: initialName.toUpperCase(), rekening_nama: initialName.toUpperCase(), cabang_id: cabangId ? String(cabangId) : only });
    }
    setTried(false);
    setDupes(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mediator?.id]);
  const pickCabang = (cabangOptions?.length || 0) > 1;
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const missing = {
    nama: !f.nama.trim(),
    no_hp: String(f.no_hp).replace(/\D/g, '').length < 9,
    alamat: !String(f.alamat || '').trim(),
    ktp_url: !editing && !f.ktp_url,
    cabang_id: pickCabang && !f.cabang_id,
  };
  const bad = (k: keyof typeof missing) => tried && missing[k];
  const persist = async () => {
    setBusy(true);
    try {
      const body: Row = { ...f, nama: f.nama.trim().toUpperCase(), rekening_bank: String(f.rekening_bank || '').trim().toUpperCase(), rekening_nama: String(f.rekening_nama || '').trim().toUpperCase(), cabang_id: f.cabang_id ? Number(f.cabang_id) : null };
      if (!pickCabang && !editing) body.cabang_id = cabangId ? Number(cabangId) : body.cabang_id;
      if (!pickCabang && editing) delete body.cabang_id;
      let id = mediator?.id;
      if (editing) await api.put(`/master/mediators/${id}`, body);
      else id = (await api.post('/master/mediators', body)).data.ids?.[0];
      clearLookupCache();
      toast.success(editing ? 'Data mediator tersimpan' : 'Mediator baru terdaftar');
      setDupes(null);
      onSaved({ ...mediator, ...body, id });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setTried(true);
    if (Object.values(missing).some(Boolean))
      return toast.error(`Lengkapi Nama, No. HP, Alamat${pickCabang ? ', Cabang' : ''}${editing ? '' : ', dan foto KTP/SIM'}`);
    setBusy(true);
    try {
      const r = await api.get('/mediators/_check-phone', { params: { no_hp: f.no_hp, exclude: mediator?.id || 0 } });
      if (r.data.length) {
        setDupes(r.data);
        return;
      }
    } catch {
      /* cek gagal: lanjut simpan */
    } finally {
      setBusy(false);
    }
    await persist();
  };
  const input = (k: string, label: string, opts: { req?: boolean; upper?: boolean; ph?: string; tel?: boolean } = {}) => (
    <div>
      <label className="mb-1 block text-sm font-medium">
        {label} {opts.req && <span className="text-red-500">*</span>}
      </label>
      <input
        className={cn('input', bad(k as keyof typeof missing) && '!border-red-400 ring-2 ring-red-100')}
        value={f[k] ?? ''}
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
      title={<span className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-brand-700" /> {editing ? 'Edit Data Mediator' : 'Registrasi Mediator Baru'}</span>}
      footer={
        dupes ? (
          <>
            <Button variant="secondary" onClick={() => setDupes(null)}>Periksa lagi</Button>
            <Button onClick={persist} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Tetap simpan</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Batal</Button>
            <Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} {submitLabel || 'Simpan'}</Button>
          </>
        )
      }
    >
      {dupes ? (
        <div className="space-y-3 text-sm">
          <div className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>No. HP <b>{f.no_hp}</b> sudah dipakai mediator lain. Pastikan ini bukan orang yang sama agar mediator tidak terdaftar dua kali.</div>
          </div>
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {dupes.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{d.nama}</div>
                  <div className="text-xs text-slate-500">{d.cabang_name || 'Semua cabang'}{Number(d.is_active ?? 1) ? '' : ' · Nonaktif'}</div>
                </div>
                <span className="font-mono text-xs text-slate-500">{d.no_hp}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {!pickCabang && (
            <p className="mb-4 text-sm text-slate-500">
              Cabang penanggung jawab: <b className="text-slate-700 dark:text-slate-200">{(editing ? mediator?.cabang_name : cabangName) || cabangOptions?.[0]?.label || 'Semua cabang'}</b>
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {input('nama', 'Nama Lengkap', { req: true, upper: true })}
            {input('no_hp', 'No. HP / WhatsApp', { req: true, tel: true, ph: '08xxxxxxxxxx' })}
            <div className="sm:col-span-2">{input('alamat', 'Alamat Domisili', { req: true })}</div>
            {pickCabang && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-sm font-medium">Cabang Penanggung Jawab <span className="text-red-500">*</span></label>
                <select className={cn('input', bad('cabang_id') && '!border-red-400 ring-2 ring-red-100')} value={f.cabang_id} onChange={(e) => set('cabang_id', e.target.value)}>
                  <option value="">Pilih cabang…</option>
                  {cabangOptions!.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            )}
            <div className="sm:col-span-2 -mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Rekening Bank (opsional)</div>
            {input('rekening_bank', 'Nama Bank', { upper: true, ph: 'BCA / BRI / MANDIRI' })}
            {input('rekening_nomor', 'No. Rekening')}
            <div className="sm:col-span-2">{input('rekening_nama', 'Atas Nama Rekening', { upper: true })}</div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">
                Foto KTP/SIM {!editing && <span className="text-red-500">*</span>}
              </label>
              <div className={cn('rounded-xl', bad('ktp_url') && 'ring-2 ring-red-300')}>
                <KtpPicker value={f.ktp_url} onChange={(u) => set('ktp_url', u)} />
              </div>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Modal registrasi instan mediator baru di cabang penugasan (dari form Fee Mediator). */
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
  return <MediatorFormModal open={open} initialName={initialName} cabangId={cabangId} cabangName={cabangName} submitLabel="Simpan & Pilih Mediator" onClose={onClose} onSaved={onSaved} />;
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
            <AttachmentLink href={selected.ktp_url} title={`KTP/SIM ${selected.nama}`} className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900">
              <Eye className="h-3.5 w-3.5" /> Lihat KTP
            </AttachmentLink>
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
