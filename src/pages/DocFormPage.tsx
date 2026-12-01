// Halaman form pengajuan (pengganti modal): kartu bagian bernomor, panel ringkasan menempel,
// validasi langsung, simpan otomatis di browser, dan bar aksi bawah untuk HP.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Circle,
  Copy,
  FileText,
  Landmark,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api, errMsg, uploadFile } from '../lib/api';
import { cn, formatCurrency, formatNumber, today } from '../lib/utils';
import { activeSteps, isBranchRole, MODULES, type Field, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { FieldInput } from '../components/FieldInput';
import { confetti, Spinner, useToast } from '../components/ui';
import { refreshBadges } from '../components/Shell';
import { FORM_LAYOUTS, type FormSection } from '../lib/formLayout';

type Row = Record<string, any>;
const NUMERIC = ['money', 'number', 'percent'];
const empty = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

function blankItem(fields: Field[]) {
  const it: Row = { is_approved: 1 };
  for (const f of fields) {
    if (f.default !== undefined) it[f.name] = f.default;
    if (f.type === 'date') it[f.name] = today();
  }
  return it;
}

export default function DocFormPage({ moduleKey }: { moduleKey: ModuleKey }) {
  const mod = MODULES[moduleKey];
  const layout = FORM_LAYOUTS[moduleKey];
  const params = useParams();
  const editId = params.id ? Number(params.id) : null;
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const cabangAll = useCabangList();
  const storeKey = `bm_form_${moduleKey}_${editId || 'new'}_${user?.id}`;

  const [loaded, setLoaded] = useState(false);
  const [cabangId, setCabangId] = useState('');
  const [header, setHeader] = useState<Row>({});
  const [items, setItems] = useState<Row[]>([]);
  const [footOpen, setFootOpen] = useState(false);
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('');
  const [tried, setTried] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [restored, setRestored] = useState(false);
  const [dups, setDups] = useState<any[]>([]);
  const [docNumber, setDocNumber] = useState('');
  const itemFields = mod.itemFields || [];
  const gridFields = itemFields.filter((f) => !layout.hideInGrid?.includes(f.name));
  /** Desktop: semua modul memakai grid rapat ala Excel; HP: kartu per baris */
  const useTable = true;

  const cabangOptions = useMemo(
    () => (user && isBranchRole(user.role) ? cabangAll.filter((c) => user.cabang_ids.includes(c.id)) : cabangAll),
    [cabangAll, user],
  );
  const cabang = cabangAll.find((c) => String(c.id) === String(cabangId));

  // ---------- muat data ----------
  useEffect(() => {
    setLoaded(false);
    const local = (() => {
      try {
        return JSON.parse(localStorage.getItem(storeKey) || 'null');
      } catch {
        return null;
      }
    })();
    const applyLocal = () => {
      if (!local) return false;
      setHeader(local.header || {});
      setItems(local.items || []);
      setCabangId(String(local.cabangId || ''));
      setSavedAt(local.at ? new Date(local.at) : null);
      setRestored(true);
      setDirty(true);
      return true;
    };
    if (editId) {
      api
        .get(`/tx/${moduleKey}/${editId}`)
        .then((r) => {
          const d = r.data.doc;
          if (d.status !== 'DRAFT') {
            toast.error('Dokumen ini sudah diajukan dan tidak bisa diubah');
            navigate(`${mod.path}?id=${editId}`, { replace: true });
            return;
          }
          setDocNumber(d[mod.numberField] || '');
          if (!(local && local.at && new Date(local.at) > new Date(String(d.updated_at || 0).replace(' ', 'T')) && applyLocal())) {
            setHeader(d);
            setItems(r.data.items || []);
            setCabangId(String(d.cabang_id));
          }
          setLoaded(true);
        })
        .catch((e) => {
          toast.error(errMsg(e));
          navigate(mod.path, { replace: true });
        });
    } else {
      if (!applyLocal()) {
        const h: Row = {};
        for (const f of mod.headerFields) {
          if (f.default !== undefined) h[f.name] = f.default;
          if (f.type === 'date' && f.required) h[f.name] = today();
        }
        setHeader(h);
        setItems(mod.itemFields ? [blankItem(itemFields)] : []);
        setCabangId(String(user?.cabang_id || user?.cabang_ids?.[0] || ''));
      }
      setLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleKey, editId]);

  useEffect(() => {
    if (!cabangId && cabangOptions.length === 1) setCabangId(String(cabangOptions[0].id));
  }, [cabangOptions, cabangId]);

  // ---------- simpan otomatis di browser ----------
  useEffect(() => {
    if (!loaded || !dirty) return;
    const t = setTimeout(() => {
      try {
        const at = new Date();
        localStorage.setItem(storeKey, JSON.stringify({ header, items, cabangId, at }));
        setSavedAt(at);
      } catch {
        /* abaikan */
      }
    }, 800);
    return () => clearTimeout(t);
  }, [header, items, cabangId, dirty, loaded, storeKey]);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirty && !busy) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty, busy]);

  const touch = () => setDirty(true);
  const setH = (k: string, v: any) => {
    touch();
    setHeader((h) => ({ ...h, [k]: v }));
  };
  const patchH = (p: Row) => {
    touch();
    setHeader((h) => ({ ...h, ...p }));
  };
  const setI = (idx: number, patch: Row) => {
    touch();
    setItems((l) => l.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };
  const addItem = (focus = true) => {
    touch();
    setItems((l) => [...l, blankItem(itemFields)]);
    if (focus)
      setTimeout(() => {
        const rows = document.querySelectorAll<HTMLElement>('[data-item-row]');
        rows[rows.length - 1]?.querySelector<HTMLElement>('input:not([disabled]),select')?.focus();
      }, 50);
  };
  const dupItem = (idx: number) => {
    touch();
    setItems((l) => {
      const c = { ...l[idx] };
      delete c.id;
      return [...l.slice(0, idx + 1), c, ...l.slice(idx + 1)];
    });
  };
  const delItem = (idx: number) => {
    touch();
    setItems((l) => l.filter((_, i) => i !== idx));
  };
  const pickFill = (fill: Record<string, string> | undefined, row: any, apply: (p: Row) => void) => {
    if (!fill) return;
    const p: Row = {};
    for (const [dst, col] of Object.entries(fill)) p[dst] = row[col];
    apply(p);
  };

  // ---------- hitung otomatis ----------
  const computed = useMemo(() => {
    const h = { ...header };
    const its = items.map((i) => ({ ...i }));
    mod.compute?.(h, its);
    return { h, its };
  }, [header, items, mod]);

  // ---------- deteksi invoice ganda (Fee Mediator) ----------
  useEffect(() => {
    if (moduleKey !== 'mediator' || !loaded) return;
    const nos = items.map((i) => String(i.no_invoice || '').trim()).filter(Boolean);
    if (!nos.length) return setDups([]);
    const local = nos.filter((x, i) => nos.indexOf(x) !== i).map((x) => ({ no_invoice: x, no_pengajuan: 'baris ganda di form ini' }));
    const t = setTimeout(() => {
      api
        .get('/tx/mediator/_check-invoice', { params: { no: nos.join(','), exclude: editId || 0 } })
        .then((r) => setDups([...local, ...r.data.duplicates]))
        .catch(() => setDups(local));
    }, 500);
    return () => clearTimeout(t);
  }, [items, moduleKey, loaded, editId]);
  const dupNos = new Set(dups.map((d) => String(d.no_invoice)));

  // ---------- validasi ----------
  const fieldByName = useMemo(() => Object.fromEntries(mod.headerFields.map((f) => [f.name, f])), [mod]);
  const isVisible = useCallback((name: string) => !layout.visibleWhen?.[name] || layout.visibleWhen[name](header), [layout, header]);
  const isRequired = useCallback(
    (f: Field) => !f.computed && isVisible(f.name) && (!!f.required || !!layout.requiredWhen?.[f.name]?.(header)),
    [layout, header, isVisible],
  );

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!cabangId) e.__cabang = 'Pilih cabang';
    for (const f of mod.headerFields) if (isRequired(f) && empty(header[f.name])) e[f.name] = `${f.label} wajib diisi`;
    if (mod.itemFields) {
      if (!items.length) e.__items = 'Minimal satu baris wajib diisi';
      items.forEach((it, i) => {
        for (const f of itemFields) if (f.required && !f.computed && empty(it[f.name])) e[`${i}:${f.name}`] = `${f.label} wajib diisi`;
      });
    }
    return e;
  }, [cabangId, header, items, mod, itemFields, isRequired]);
  const errCount = Object.keys(errors).length;
  const showErr = (k: string) => (tried ? errors[k] : undefined);
  const badItemRows = new Set(Object.keys(errors).filter((k) => /^\d+:/.test(k)).map((k) => Number(k.split(':')[0])));

  const sectionState = (s: FormSection) => {
    let req = 0;
    let bad = 0;
    for (const name of s.fields || []) {
      if (name === '__cabang') {
        req++;
        if (errors.__cabang) bad++;
        continue;
      }
      const f = fieldByName[name];
      if (f && isRequired(f)) {
        req++;
        if (errors[name]) bad++;
      }
    }
    if (s.items) {
      req += Math.max(items.length, 1);
      bad += errors.__items ? 1 : badItemRows.size;
    }
    return { req, bad };
  };
  const states = layout.sections.map(sectionState);
  const reqTotal = states.reduce((s, x) => s + x.req, 0);
  const okTotal = states.reduce((s, x) => s + x.req - x.bad, 0);
  const pct = reqTotal ? Math.round((okTotal / reqTotal) * 100) : 100;
  const lacking = layout.sections.map((sec, i) => ({ s: sec, st: states[i] })).filter((x) => x.st.req > 0 && x.st.bad > 0);

  // ---------- simpan ----------
  const save = async (submit: boolean) => {
    if (busy) return;
    if (submit && errCount) {
      setTried(true);
      toast.error(`Masih ada ${errCount} isian yang perlu dilengkapi`);
      setTimeout(() => document.querySelector('[data-err="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
      return;
    }
    if (!submit && !cabangId) {
      setTried(true);
      toast.error('Pilih cabang terlebih dahulu');
      return;
    }
    if (dups.length && !confirm('Terdapat nomor invoice duplikat. Tetap lanjutkan?')) return;
    setBusy(submit ? 'submit' : 'draft');
    try {
      const payload = { cabang_id: cabangId, header, items, submit };
      let id = editId || 0;
      if (editId) {
        await api.put(`/tx/${moduleKey}/${editId}`, payload);
        if (submit) await api.post(`/tx/${moduleKey}/${editId}/submit`);
      } else {
        const r = await api.post(`/tx/${moduleKey}`, payload);
        id = r.data.id;
      }
      try {
        localStorage.removeItem(storeKey);
      } catch {
        /* abaikan */
      }
      setDirty(false);
      if (submit) confetti();
      toast.success(submit ? 'Pengajuan berhasil dikirim' : 'Draft tersimpan');
      refreshBadges();
      navigate(`${mod.path}?id=${id}`, { replace: true });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!mod.noDraft) saveRef.current(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [mod.noDraft]);

  const leave = () => {
    if (dirty && !confirm('Perubahan yang belum disimpan ke server akan tetap tersimpan sementara di browser ini. Keluar dari halaman?')) return;
    navigate(editId ? `${mod.path}?id=${editId}` : mod.path);
  };
  const discardLocal = () => {
    if (!confirm('Buang isian yang dipulihkan dan mulai dari awal?')) return;
    try {
      localStorage.removeItem(storeKey);
    } catch {
      /* abaikan */
    }
    setRestored(false);
    setDirty(false);
    navigate(0);
  };

  if (!loaded) return <Spinner />;

  const totalField = fieldByName[mod.totalField];
  const total = Number(computed.h[mod.totalField] || 0);
  const steps = activeSteps(mod, !!Number(cabang?.adh_approval_active));
  const flowSteps = [
    { label: 'Anda', sub: 'mengajukan', active: true },
    ...steps.map((st) => ({ label: st.label, sub: st.itemVerification ? 'verifikasi item' : st.parallel ? 'paralel' : '', active: false })),
    { label: 'Selesai', sub: '', active: false },
  ];
  const titleVerb = editId ? 'Ubah' : 'Buat';

  // ---------- render bantu ----------
  const renderField = (name: string, span?: boolean): ReactNode => {
    if (name === '__cabang') {
      const err = showErr('__cabang');
      return (
        <FieldShell key={name} label="Cabang" required error={err} hint={editId ? 'Cabang tidak bisa diubah setelah dokumen dibuat' : undefined}>
          <select
            className={cn('input', err && '!border-red-400 ring-2 ring-red-100')}
            value={cabangId}
            disabled={!!editId}
            onChange={(e) => {
              touch();
              setCabangId(e.target.value);
            }}
          >
            <option value="">- Pilih cabang -</option>
            {cabangOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </FieldShell>
      );
    }
    const f = fieldByName[name];
    if (!f || !isVisible(name)) return null;
    const err = showErr(name);
    const wide = span || f.type === 'textarea' || f.span === 2 || f.type === 'file';
    return (
      <FieldShell key={name} label={f.label} required={isRequired(f)} auto={f.computed} error={err} className={wide ? 'sm:col-span-2' : ''}>
        {f.type === 'file' ? (
          <FileDrop value={header[name]} onChange={(v) => setH(name, v)} compact={name === 'ktp_url'} />
        ) : f.type === 'textarea' ? (
          <div>
            <textarea
              className={cn('input min-h-24', err && '!border-red-400 ring-2 ring-red-100')}
              value={header[name] ?? ''}
              maxLength={2000}
              placeholder={f.name === 'tim_peserta' ? 'Contoh:\nBudi - Mekanik\nSiti - Service Advisor' : undefined}
              onChange={(e) => setH(name, e.target.value)}
            />
            <div className="mt-1 text-right text-[11px] text-slate-400">{String(header[name] ?? '').length}/2000</div>
          </div>
        ) : (
          <FieldInput
            field={f}
            value={f.computed ? computed.h[name] ?? header[name] : header[name]}
            invalid={!!err}
            onChange={(v) => setH(name, v)}
            onPick={(row) => pickFill(f.fill, row, patchH)}
          />
        )}
      </FieldShell>
    );
  };

  const itemCell = (f: Field, it: Row, idx: number, compact: boolean) => {
    const err = showErr(`${idx}:${f.name}`);
    const v = f.computed ? computed.its[idx]?.[f.name] ?? it[f.name] : it[f.name];
    if (f.computed) {
      return NUMERIC.includes(f.type) ? (
        <div className={cn('whitespace-nowrap text-right font-semibold tabular-nums', compact ? 'flex h-8 items-center justify-end rounded-md bg-slate-100 px-2 text-xs dark:bg-slate-800' : 'input bg-slate-50 dark:bg-slate-800')}>
          {f.type === 'money' ? formatCurrency(v) : f.type === 'percent' ? `${formatNumber(v)}%` : formatNumber(v)}
        </div>
      ) : (
        <div className={cn('truncate', compact ? 'flex h-8 items-center justify-center rounded-md bg-slate-100 px-2 font-mono text-[11px] text-slate-500 dark:bg-slate-800' : 'input bg-slate-50 dark:bg-slate-800')}>
          {v ? (compact ? v : <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-slate-800">{v}</span>) : <span className="text-slate-300">—</span>}
        </div>
      );
    }
    const dupErr = f.name === 'no_invoice' && it.no_invoice && dupNos.has(String(it.no_invoice).trim());
    return (
      <div data-err={err ? '1' : undefined} title={err ? `${f.label} wajib diisi` : dupErr ? 'Invoice sudah pernah diklaim' : undefined}>
        <FieldInput field={f} value={v} invalid={!!err || !!dupErr} onChange={(x) => setI(idx, { [f.name]: x })} onPick={(row) => pickFill(f.fill, row, (p) => setI(idx, p))} />
        {!compact && err && <div className="mt-0.5 text-[11px] text-red-600">Wajib diisi</div>}
        {!compact && dupErr && <div className="mt-0.5 text-[11px] text-red-600">Invoice sudah pernah diklaim</div>}
      </div>
    );
  };

  const rowActions = (idx: number) => (
    <div className="flex items-center justify-end gap-0.5">
      <IconBtn title="Duplikat baris" onClick={() => dupItem(idx)}>
        <Copy className="h-4 w-4" />
      </IconBtn>
      <IconBtn title="Hapus baris" danger onClick={() => delItem(idx)} disabled={items.length === 1}>
        <Trash2 className="h-4 w-4" />
      </IconBtn>
    </div>
  );

  const itemsBlock = (
    <div>
      {dups.length > 0 && (
        <div className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/20">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            Nomor invoice sudah pernah diklaim:{' '}
            {dups.map((d, i) => (
              <span key={i} className="mr-2 font-semibold">
                {d.no_invoice} ({d.no_pengajuan})
              </span>
            ))}
          </div>
        </div>
      )}
      {tried && errors.__items && <div className="mx-5 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" data-err="1">{errors.__items}</div>}

      {/* Grid baris (desktop) */}
      {useTable && (
        <div
          className="hidden overflow-x-auto px-4 pt-4 sm:px-5 md:block"
          onKeyDown={(e) => {
            const row = (e.target as HTMLElement).closest('[data-item-row]');
            if (e.key === 'Enter' && row && (e.target as HTMLElement).tagName === 'INPUT' && Number(row.getAttribute('data-item-row')) === items.length - 1) {
              e.preventDefault();
              addItem();
            }
          }}
        >
          <table className="xl-grid w-full border-collapse text-xs">
            <thead>
              <tr className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <th className="w-9 border border-slate-200 bg-slate-100 px-1 py-2 text-center dark:border-slate-700 dark:bg-slate-800">#</th>
                {gridFields.map((f) => (
                  <th
                    key={f.name}
                    style={{ minWidth: colWidth(f) }}
                    className={cn(
                      'border border-slate-200 bg-slate-100 px-2 py-2 leading-tight dark:border-slate-700 dark:bg-slate-800',
                      NUMERIC.includes(f.type) ? 'text-right' : f.computed ? 'text-center' : 'text-left',
                    )}
                  >
                    {f.label}
                    {f.required && !f.computed && <span className="text-red-500"> *</span>}
                  </th>
                ))}
                <th className="w-16 border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800" />
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => (
                <tr
                  key={idx}
                  data-item-row={idx}
                  className={cn('bg-white transition-colors hover:bg-brand-50/40 dark:bg-slate-900 dark:hover:bg-slate-800/60', badItemRows.has(idx) && tried && '!bg-red-50/70 dark:!bg-red-900/10', it.is_approved === 0 && 'opacity-60')}
                >
                  <td className="border border-slate-200 px-1 text-center text-[11px] font-semibold text-slate-400 dark:border-slate-700">{idx + 1}</td>
                  {gridFields.map((f) => (
                    <td key={f.name} className="border border-slate-200 p-0.5 dark:border-slate-700">
                      {itemCell(f, it, idx, true)}
                    </td>
                  ))}
                  <td className="border border-slate-200 px-1 dark:border-slate-700">{rowActions(idx)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Kartu per baris (HP selalu; desktop untuk modul berkolom banyak) */}
      <div className="space-y-3 p-4 sm:p-5 md:hidden">
        {items.map((it, idx) => {
          const titleVal = layout.itemTitleField ? computed.its[idx]?.[layout.itemTitleField] ?? it[layout.itemTitleField] : '';
          const sub = layout.itemTotalField ? computed.its[idx]?.[layout.itemTotalField] : undefined;
          return (
            <div
              key={idx}
              data-item-row={idx}
              className={cn(
                'rounded-xl border bg-white shadow-sm transition-shadow hover:shadow-md dark:bg-slate-900',
                badItemRows.has(idx) && tried ? 'border-red-300 dark:border-red-800' : 'border-slate-200 dark:border-slate-800',
              )}
            >
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-100 px-1.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{idx + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{titleVal || <span className="font-normal text-slate-400">Baris baru</span>}</span>
                {sub !== undefined && <span className="whitespace-nowrap text-sm font-bold tabular-nums text-brand-700">{formatCurrency(sub)}</span>}
                {it.is_approved === 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">Ditolak approver</span>}
                {rowActions(idx)}
              </div>
              <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
                {itemFields.map((f) => (
                  <div key={f.name} className={cn(f.name === layout.itemTitleField || f.type === 'lookup' ? 'col-span-2' : '', f.type === 'lookup' && 'lg:col-span-2')}>
                    <label className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-500">
                      {f.label}
                      {f.required && !f.computed && <span className="text-red-500">*</span>}
                      {f.computed && <span className="rounded bg-slate-100 px-1 text-[10px] font-normal text-slate-400 dark:bg-slate-800">otomatis</span>}
                    </label>
                    {itemCell(f, it, idx, false)}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-4 mt-2 hidden items-center justify-end gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 sm:mx-5 md:flex dark:border-slate-700 dark:bg-slate-900">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{totalField?.label || 'Total'}</span>
        <span className="text-base font-bold tabular-nums">{formatCurrency(total)}</span>
        {(layout.summary || []).map((l) => (
          <span key={l.label} className="border-l border-slate-200 pl-3 text-xs text-slate-500 dark:border-slate-700">
            {l.label} <b className={cn('tabular-nums text-slate-800 dark:text-slate-100', l.get(computed.h) < 0 && 'text-red-600')}>{l.kind === 'number' ? formatNumber(l.get(computed.h)) : formatCurrency(l.get(computed.h))}</b>
          </span>
        ))}
      </div>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5 md:pt-3">
        <button
          type="button"
          onClick={() => addItem()}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white/60 py-2.5 text-sm font-medium text-slate-500 transition hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-700 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" /> Tambah baris
        </button>
        {<p className="mt-2 hidden text-center text-[11px] text-slate-400 md:block">Tips: tekan Enter di baris terakhir untuk menambah baris baru • Ctrl+S simpan draft</p>}
      </div>
    </div>
  );

  const mediatorCard =
    header.mediator_id ? (
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-4 dark:border-slate-800 dark:from-slate-800 dark:to-slate-900">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">
          {String(header.nama_mediator || '?').split(/\s+/).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{header.nama_mediator || 'Mediator'}</div>
          <div className="flex items-center gap-1 truncate text-xs text-slate-500">
            <Landmark className="h-3.5 w-3.5" />
            {header.bank_name ? `${header.bank_name} • ${header.bank_account_no || '-'} • a.n. ${header.bank_account_name || '-'}` : 'Rekening belum terdaftar di master mediator'}
          </div>
        </div>
        {header.ktp_url && (
          <a href={header.ktp_url} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-white dark:border-slate-700">
            Lihat KTP
          </a>
        )}
      </div>
    ) : null;

  const kpi = (() => {
    const h = computed.h;
    const ach = Number(h.achievement_rate || 0);
    const ue = Number(h.target_unit_entry) ? (Number(h.actual_unit_entry || 0) / Number(h.target_unit_entry)) * 100 : 0;
    const laba = Number(h.laba_operasional || 0);
    return (
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Actual Revenue" value={formatCurrency(h.actual_revenue)} sub="Jasa + Part" />
        <Kpi label="Pencapaian Revenue" value={`${formatNumber(ach)}%`} bar={ach} />
        <Kpi label="Pencapaian Unit" value={`${formatNumber(h.actual_unit_entry || 0)} / ${formatNumber(h.target_unit_entry || 0)}`} bar={ue} />
        <Kpi label="Cost per Unit" value={formatCurrency(h.cost_per_unit)} sub={<span className={laba < 0 ? 'text-red-600' : 'text-emerald-600'}>Laba {formatCurrency(laba)}</span>} />
      </div>
    );
  })();

  const actionButtons = (mobile = false) => (
    <>
      {!mobile && (
        <button type="button" onClick={leave} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
          Batal
        </button>
      )}
      {!mod.noDraft && (
        <button
          type="button"
          onClick={() => save(false)}
          disabled={!!busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          {busy === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {mobile ? <><span className="lg:hidden">Draft</span><span className="hidden lg:inline">Simpan Draft</span></> : 'Simpan Draft'}
        </button>
      )}
      <button
        type="button"
        onClick={() => save(true)}
        disabled={!!busy}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-60"
      >
        {busy === 'submit' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Ajukan <ArrowRight className="h-4 w-4" />
      </button>
    </>
  );

  return (
    <div className="pb-28 lg:pb-0">
      {/* Header halaman (menempel) */}
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 mb-5 sm:-mt-5 border-b border-slate-200 bg-white/90 px-3 py-3 backdrop-blur sm:-top-5 sm:-mx-5 sm:px-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
          <Link to={mod.path} className="hover:text-brand-700 hover:underline">
            {mod.title}
          </Link>
          <span>/</span>
          <span className="font-medium text-slate-700 dark:text-slate-300">{editId ? docNumber || 'Ubah Draft' : 'Pengajuan Baru'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={leave} aria-label="Kembali" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight sm:text-lg">
              {titleVerb} {mod.title}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> {mod.noDraft ? 'Baru' : 'Draft'}
              </span>
              {dirty && savedAt ? <span>Tersimpan sementara {savedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span> : <span className="hidden sm:inline">Belum ada perubahan</span>}
            </div>
          </div>
        </div>
      </div>

      {restored && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-900/50 dark:bg-sky-900/20 dark:text-sky-200">
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span className="flex-1">Isian terakhir yang belum dikirim telah dipulihkan{savedAt ? ` (${savedAt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })})` : ''}.</span>
          <button type="button" onClick={discardLocal} className="rounded-lg px-2 py-1 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/40">
            Mulai dari awal
          </button>
          <button type="button" onClick={() => setRestored(false)} aria-label="Tutup" className="rounded p-1 hover:bg-sky-100 dark:hover:bg-sky-900/40">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {header.revision_notes && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>Catatan revisi dari approver:</b> {header.revision_notes}
          </div>
        </div>
      )}

      <div className="space-y-5">
          {layout.sections.map((s, i) => {
            const st = states[i];
            const done = st.req > 0 && st.bad === 0;
            return (
              <section key={s.key} className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
                  <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold', done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-200')}>
                    {done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold leading-tight">{s.title}</h2>
                    {s.desc && <p className="text-xs text-slate-500">{s.items ? `${items.length} baris • ${s.desc}` : s.desc}</p>}
                  </div>
                  {s.items ? (
                    <button type="button" onClick={() => addItem()} className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 dark:bg-brand-900/30 dark:text-brand-200">
                      <Plus className="h-3.5 w-3.5" /> Tambah
                    </button>
                  ) : st.req > 0 ? (
                    done ? (
                      <span className="text-xs font-semibold text-emerald-600">Lengkap</span>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">{st.req - st.bad}/{st.req} wajib terisi</span>
                    )
                  ) : (
                    <span className="text-xs text-slate-400">Opsional</span>
                  )}
                </div>
                {s.items ? (
                  <div className="rounded-b-2xl bg-slate-100 dark:bg-slate-950/60">{itemsBlock}</div>
                ) : (
                  <div className="rounded-b-2xl bg-slate-100 p-4 sm:p-5 dark:bg-slate-950/60">
                    {s.mediatorCard && mediatorCard}
                    {s.mediatorCard && String(header.payment_method || '').toUpperCase() === 'CASH' && (
                      <div className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">Pembayaran CASH: data rekening tidak diperlukan, isi alasan pembayaran tunai.</div>
                    )}
                    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">{(s.fields || []).map((name) => renderField(name))}</div>
                    {s.kpi && kpi}
                  </div>
                )}
              </section>
            );
          })}
      </div>

      {/* Footer melayang: total, kelengkapan, alur persetujuan & aksi */}
      <div className="no-print fixed inset-x-0 bottom-[57px] z-30 lg:sticky lg:-bottom-5 lg:-mx-5 lg:-mb-5 lg:mt-6">
        {footOpen && (
          <div className="max-h-[50vh] space-y-3 overflow-y-auto border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-5 dark:border-slate-800 dark:bg-slate-900/95">
            {(mod.itemFields || (layout.summary || []).length > 0) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {mod.itemFields && <FootStat label="Baris" value={String(items.length)} />}
                {(layout.summary || []).map((l) => (
                  <FootStat key={l.label} label={l.label} value={l.kind === 'number' ? formatNumber(l.get(computed.h)) : formatCurrency(l.get(computed.h))} negative={l.get(computed.h) < 0} />
                ))}
              </div>
            )}
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Kelengkapan {pct}%</div>
              <div className="flex flex-wrap gap-1.5">
                {layout.sections.map((s, i) => {
                  const st = states[i];
                  const ok = st.bad === 0;
                  return (
                    <span
                      key={s.key}
                      title={st.req > 0 && !ok ? `${st.bad} isian kurang` : undefined}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                        st.req === 0 ? 'bg-slate-100 text-slate-500 dark:bg-slate-800' : ok ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
                      )}
                    >
                      {st.req === 0 ? <Circle className="h-3 w-3" /> : ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {s.title}
                      {st.req > 0 && !ok && <b>({st.bad})</b>}
                    </span>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Alur Persetujuan</div>
              <ol className="flex flex-wrap items-center gap-y-2 text-xs">
                {flowSteps.map((x, i, arr) => (
                  <li key={i} className="flex items-center">
                    <span className={cn('inline-flex flex-col rounded-lg border px-2.5 py-1 leading-tight', x.active ? 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-200' : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                      <span className="font-semibold">{x.label}</span>
                      {x.sub && <span className="text-[10px] opacity-70">{x.sub}</span>}
                    </span>
                    {i < arr.length - 1 && <ArrowRight className="mx-1 h-3.5 w-3.5 shrink-0 text-slate-300" />}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3 border-t border-slate-200 bg-white/95 px-3 py-2 shadow-[0_-6px_20px_rgba(15,23,42,.08)] backdrop-blur sm:px-5 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="min-w-0 shrink rounded-xl bg-gradient-to-br from-brand-700 to-brand-800 px-3.5 py-1.5 text-white shadow-sm sm:min-w-[170px]">
            <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-white/70">
              <span className="truncate">{totalField?.label || 'Total'}</span>
              {cabang?.code && <span className="rounded bg-white/15 px-1 font-semibold normal-case">{cabang.code}</span>}
            </div>
            <div className="truncate text-lg font-bold leading-tight tabular-nums">{formatCurrency(total)}</div>
            <div className="hidden truncate text-[10px] text-white/75 sm:block">
              {[mod.itemFields ? `${items.length} baris` : '', ...(layout.summary || []).map((l) => `${l.label} ${l.kind === 'number' ? formatNumber(l.get(computed.h)) : formatCurrency(l.get(computed.h))}`)].filter(Boolean).join(' • ')}
            </div>
          </div>

          <button type="button" onClick={() => setFootOpen((o) => !o)} className="hidden w-52 shrink-0 rounded-lg px-2 py-1 text-left hover:bg-slate-50 md:block dark:hover:bg-slate-800" title="Lihat detail kelengkapan">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Kelengkapan</span>
              <span className={cn('font-bold', pct === 100 ? 'text-emerald-600' : 'text-slate-500')}>{pct}%</span>
            </div>
            <div className="my-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={cn('h-1.5 rounded-full transition-all', pct === 100 ? 'bg-emerald-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
            </div>
            <div className={cn('truncate text-[11px]', lacking.length ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600')}>
              {lacking.length ? `Kurang: ${lacking.map((x) => `${x.s.title} (${x.st.bad})`).join(', ')}` : 'Semua isian wajib lengkap'}
            </div>
          </button>

          <div className="hidden min-w-0 flex-1 border-l border-slate-200 pl-3 xl:block dark:border-slate-800">
            <div className="mb-1 text-[11px] font-semibold text-slate-500">Alur Persetujuan</div>
            <ol className="flex items-center overflow-hidden whitespace-nowrap text-[10.5px] [mask-image:linear-gradient(to_right,black_88%,transparent)]" title={flowSteps.map((x) => x.label).join(' → ')}>
              {flowSteps.map((x, i, arr) => (
                <li key={i} className="flex shrink-0 items-center">
                  <span className={cn('rounded border px-1 py-px font-semibold', x.active ? 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-200' : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300')} title={x.sub || undefined}>
                    {x.label}
                  </span>
                  {i < arr.length - 1 && <ArrowRight className="mx-0.5 h-3 w-3 shrink-0 text-slate-300" />}
                </li>
              ))}
            </ol>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setFootOpen((o) => !o)}
              title={footOpen ? 'Sembunyikan detail' : 'Detail kelengkapan & alur'}
              className="relative flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <span className={cn('md:hidden', pct === 100 ? 'text-emerald-600' : 'text-slate-600 dark:text-slate-300')}>{pct}%</span>
              <ChevronUp className={cn('h-4 w-4 transition', footOpen && 'rotate-180')} />
            </button>
            {actionButtons(true)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- komponen kecil ----------
/** Lebar minimum kolom grid rincian item (px) */
function colWidth(f: Field) {
  if (f.computed) return NUMERIC.includes(f.type) ? 115 : 90;
  if (f.type === 'date') return 128;
  if (f.type === 'lookup') return 170;
  if (f.type === 'money') return 120;
  if (f.type === 'percent') return 72;
  if (f.type === 'number') return 64;
  if (/keterangan|item|description|pekerjaan|catatan/.test(f.name)) return 190;
  return 110;
}
function FieldShell({
  label,
  required,
  auto,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  auto?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className} data-err={error ? '1' : undefined}>
      <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="text-red-500">*</span>}
        {auto && <span className="rounded bg-slate-100 px-1.5 text-[10px] font-normal text-slate-500 dark:bg-slate-800">otomatis</span>}
      </label>
      {children}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

function IconBtn({ children, title, onClick, danger, disabled }: { children: ReactNode; title: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn('rounded-md p-1.5 transition disabled:opacity-30', danger ? 'text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800')}
    >
      {children}
    </button>
  );
}

function FootStat({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 dark:bg-slate-800">
      <span className="text-slate-500">{label} </span>
      <b className={cn('tabular-nums', negative && 'text-red-600')}>{value}</b>
    </div>
  );
}

function Kpi({ label, value, sub, bar }: { label: string; value: string; sub?: ReactNode; bar?: number }) {
  const b = Math.max(0, Math.min(100, bar || 0));
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 truncate text-base font-bold tabular-nums">{value}</div>
      {bar !== undefined && (
        <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700">
          <div className={cn('h-1.5 rounded-full', b >= 100 ? 'bg-emerald-500' : b >= 70 ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${b}%` }} />
        </div>
      )}
      {sub && <div className="mt-1 text-xs">{sub}</div>}
    </div>
  );
}

function FileDrop({ value, onChange, compact }: { value: any; onChange: (v: any) => void; compact?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = async (f?: File) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast.error('Ukuran file maksimal 5 MB');
    setBusy(true);
    try {
      onChange(await uploadFile(f));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  if (value) {
    const isImg = /\.(png|jpe?g|gif|webp)$/i.test(String(value));
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        {isImg ? <img src={value} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <FileText className="h-10 w-10 text-slate-400" />}
        <a href={value} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium text-brand-700 hover:underline">
          {String(value).split('/').pop()}
        </a>
        <button type="button" onClick={() => inputRef.current?.click()} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          Ganti
        </button>
        <IconBtn title="Hapus file" danger onClick={() => onChange('')}>
          <Trash2 className="h-4 w-4" />
        </IconBtn>
        <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      </div>
    );
  }
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-center text-sm transition',
        compact ? 'py-4' : 'py-8',
        over ? 'border-brand-400 bg-brand-50 dark:bg-brand-900/20' : 'border-slate-200 bg-slate-50 hover:border-brand-300 dark:border-slate-700 dark:bg-slate-800/40',
      )}
    >
      {busy ? <Loader2 className="h-6 w-6 animate-spin text-brand-600" /> : <UploadCloud className="h-6 w-6 text-slate-400" />}
      <span className="text-slate-500">
        {busy ? 'Mengunggah…' : (
          <>
            Tarik file ke sini atau <span className="font-semibold text-brand-700">pilih file</span>
          </>
        )}
      </span>
      {!compact && <span className="text-xs text-slate-400">JPG, PNG, atau PDF • maks 5 MB</span>}
      <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </label>
  );
}
