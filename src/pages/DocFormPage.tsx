// Halaman form pengajuan (pengganti modal): kartu bagian bernomor, panel ringkasan menempel,
// validasi langsung, simpan otomatis di browser, dan bar aksi bawah untuk HP.
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent as ReactFocusEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronUp,
  Circle,
  Camera,
  Copy,
  FileText,
  Banknote,
  Landmark,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api, errMsg, uploadAttachment, uploadFile } from '../lib/api';
import { cn, formatCurrency, formatNumber, today } from '../lib/utils';
import { activeSteps, duplicateItemRows, fileUrls, isBranchRole, MODULES, STATUS_LABELS, type Field, type ModuleDef, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { useCabangList } from '../components/DocForm';
import { FieldInput } from '../components/FieldInput';
import { confetti, Spinner, useToast } from '../components/ui';
import { refreshBadges } from '../components/Shell';
import { FORM_LAYOUTS, type FormSection } from '../lib/formLayout';
import { VendorRegisterModal } from '../components/VendorRegisterModal';
import { PartRegisterModal } from '../components/PartRegisterModal';
import { DuplicateItemModal, mergeDuplicateItems } from '../components/DuplicateItemModal';
import { MASTERS } from '../../shared/masters';
import { compressImage, DuplicateConflictModal, KtpUploadModal, MediatorGate, MediatorRegisterModal } from '../components/MediatorKit';
import { AttachmentLink } from '../components/Lightbox';

type Row = Record<string, any>;
const NUMERIC = ['money', 'number', 'percent'];
const empty = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

let gSeq = 0;
/** ID grup item di form (mis. grup vendor Spare Part); hanya dipakai di browser, tidak disimpan */
const newGid = () => `g${Date.now().toString(36)}${(gSeq++).toString(36)}`;
/** Beri ID grup (`_g`) pada item yang belum punya, dikelompokkan menurut kunci grup modul */
function assignGroups(mod: ModuleDef, list: Row[]): Row[] {
  const grp = mod.itemGroup;
  if (!grp) return list;
  const ids = new Map<string, string>();
  return list.map((it) => {
    if (it._g) return it;
    const k = grp.key(it);
    if (!ids.has(k)) ids.set(k, newGid());
    return { ...it, _g: ids.get(k) };
  });
}

function blankItem(fields: Field[]) {
  const it: Row = { is_approved: 1 };
  for (const f of fields) {
    if (f.default !== undefined) it[f.name] = f.default;
    if (f.type === 'date') it[f.name] = today();
  }
  return it;
}

/** Isian susulan yang harus dilengkapi cabang sebelum membuat pengajuan baru */
const BLOCKERS: Partial<Record<ModuleKey, { url: string; field: string; noun: string; state: string }>> = {
  sparepart_stock: { url: '/tx/sparepart_stock/_gr-pending', field: 'No. Good Received', noun: 'pengajuan', state: 'disetujui' },
  promo: { url: '/tx/promo/_result-pending', field: 'Actual UE', noun: 'promo', state: 'berakhir' },
};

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
  /** draft = draft biasa; resubmit = ubah & kirim ulang (belum ditandatangani Kabeng); superadmin = koreksi Super Admin */
  const [editMode, setEditMode] = useState<'draft' | 'resubmit' | 'superadmin' | null>(null);
  const [docStatus, setDocStatus] = useState('');
  const [editNote, setEditNote] = useState('');
  const [noteErr, setNoteErr] = useState(false);
  const liveEdit = editMode === 'resubmit' || editMode === 'superadmin';
  // Fee Mediator
  const isMed = moduleKey === 'mediator';
  const [mediators, setMediators] = useState<Row[]>([]);
  const [medLoading, setMedLoading] = useState(isMed);
  const [medText, setMedText] = useState('');
  const [ktpFor, setKtpFor] = useState<Row | null>(null);
  const [regOpen, setRegOpen] = useState(false);
  const [conflicts, setConflicts] = useState<Row[] | null>(null);
  /** Popup tambah vendor baru: field lookup vendor yang memanggil + baris item (null = header) */
  const [vendorReg, setVendorReg] = useState<{ field: Field; idx: number | null; text: string; gid?: string } | null>(null);
  /** Popup tambah item spare part baru (Master Spare Part) dari kolom Part Number baris item */
  const [partReg, setPartReg] = useState<{ field: Field; idx: number; text: string } | null>(null);
  /** Popup item ganda (Pengeluaran Bengkel: Item + Kategori sama): indeks baris kelompok yang sedang ditampilkan */
  const [dupRows, setDupRows] = useState<number[] | null>(null);
  /** Baris yang baru selesai diisi dan perlu dicek ganda */
  const [dupProbe, setDupProbe] = useState<number | null>(null);
  /** Kelompok ganda yang popupnya sudah ditutup; tidak ditampilkan lagi sampai isinya berubah atau pengajuan dikirim */
  const dupDismissed = useRef('');
  const itemFields = mod.itemFields || [];
  /** Item berkelompok (Spare Part: grup per vendor dengan Nomor APR sendiri). Field grup diisi di kepala grup. */
  const grp = mod.itemGroup;
  const groupFieldSet = useMemo(() => new Set(grp?.fields || []), [grp]);
  const rowFields = useMemo(() => itemFields.filter((f) => !groupFieldSet.has(f.name)), [itemFields, groupFieldSet]);
  const gridFields = rowFields.filter((f) => !layout.hideInGrid?.includes(f.name));
  /** Desktop: semua modul memakai grid rapat ala Excel; HP: kartu per baris */
  const useTable = true;

  const cabangOptions = useMemo(
    () => (user && isBranchRole(user.role) ? cabangAll.filter((c) => user.cabang_ids.includes(c.id)) : cabangAll),
    [cabangAll, user],
  );
  const cabang = cabangAll.find((c) => String(c.id) === String(cabangId));

  // Isian setelah disetujui yang masih kosong memblokir pengajuan baru: No. Good Received (Input Stok) & Actual UE (promo berakhir)
  const [blockers, setBlockers] = useState<Row[]>([]);
  const blocker = BLOCKERS[moduleKey];
  const checkBlockers = !!blocker && loaded && !liveEdit && !!cabangId;
  useEffect(() => {
    if (!checkBlockers) return setBlockers([]);
    let off = false;
    api
      .get(blocker!.url, { params: { cabang_id: cabangId } })
      .then((r) => !off && setBlockers((r.data.pending || []).filter((x: Row) => String(x.cabang_id) === String(cabangId))))
      .catch(() => !off && setBlockers([]));
    return () => {
      off = true;
    };
  }, [checkBlockers, blocker, cabangId]);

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
      setItems(assignGroups(mod, local.items || []));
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
          const mode = r.data.permissions?.editMode || null;
          if (!mode) {
            toast.error(
              d.status === 'DRAFT'
                ? 'Anda tidak berhak mengubah dokumen ini'
                : mod.autoSubmitApprove
                  ? 'Pengajuan sedang diproses approver dan tidak bisa diubah lagi'
                  : 'Pengajuan sudah ditandatangani Kepala Bengkel dan tidak bisa diubah lagi',
            );
            navigate(`${mod.path}?id=${editId}`, { replace: true });
            return;
          }
          setEditMode(mode);
          setDocStatus(d.status);
          setDocNumber(d[mod.numberField] || '');
          if (!(local && local.at && new Date(local.at) > new Date(String(d.updated_at || 0).replace(' ', 'T')) && applyLocal())) {
            setHeader(d);
            setItems(assignGroups(mod, r.data.items || []));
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
        setItems(mod.itemFields ? assignGroups(mod, [blankItem(itemFields)]) : []);
        setCabangId(String(user?.cabang_id || user?.cabang_ids?.[0] || ''));
      }
      setLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleKey, editId]);

  useEffect(() => {
    if (!cabangId && cabangOptions.length === 1) setCabangId(String(cabangOptions[0].id));
  }, [cabangOptions, cabangId]);

  // ---------- Fee Mediator: data mediator & gerbang ----------
  useEffect(() => {
    if (!isMed) return;
    setMedLoading(true);
    api
      .get('/master/_lookup/mediators')
      .then((r) => setMediators(r.data || []))
      .catch(() => setMediators([]))
      .finally(() => setMedLoading(false));
  }, [isMed]);
  useEffect(() => {
    if (isMed && loaded) setMedText(String(header.nama_mediator || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMed, loaded]);
  /** Mediator yang terdaftar di cabang penugasan (mediator tanpa cabang = berlaku semua cabang) */
  const medOptions = useMemo(
    () => (cabangId ? mediators.filter((m) => !m.cabang_id || String(m.cabang_id) === String(cabangId)) : []),
    [mediators, cabangId],
  );
  const selectedMed = isMed && header.mediator_id ? medOptions.find((m) => String(m.id) === String(header.mediator_id)) || null : null;
  const ktpOk = !!(selectedMed?.ktp_url || (medLoading && header.ktp_url));
  /** Gerbang terbuka bila mediator terdaftar di cabang DAN sudah punya foto KTP/SIM
   *  (saat data mediator masih dimuat, percayai isian yang tersimpan) */
  const mediatorOk = !isMed || (medLoading ? !!header.mediator_id && !!header.ktp_url : !!selectedMed && ktpOk);
  const MED_RESET: Row = { mediator_id: null, nama_mediator: '', ktp_url: '', bank_name: '', bank_account_no: '', bank_account_name: '', alamat_instansi: '' };
  const pickMediator = (m: Row) => {
    patchH({
      mediator_id: m.id,
      nama_mediator: m.nama,
      alamat_instansi: m.alamat || '',
      ktp_url: m.ktp_url || '',
      bank_name: m.rekening_bank || '',
      bank_account_no: m.rekening_nomor || '',
      bank_account_name: m.rekening_nama || '',
    });
    setMedText(m.nama);
    if (!m.ktp_url) setKtpFor(m);
  };
  const typeMediator = (t: string) => {
    setMedText(t);
    if (header.mediator_id && t !== String(header.nama_mediator || '')) patchH(MED_RESET);
  };
  const changeCabang = (id: string) => {
    touch();
    setCabangId(id);
    const cur = mediators.find((m) => String(m.id) === String(header.mediator_id));
    if (isMed && cur && cur.cabang_id && String(cur.cabang_id) !== String(id)) {
      patchH(MED_RESET);
      setMedText('');
      toast.error(`Mediator ${cur.nama} bukan dari cabang ini, pilihan mediator di-reset`);
    }
  };
  const onMediatorSaved = (m: Row) => {
    setMediators((l) => [...l.filter((x) => String(x.id) !== String(m.id)), m]);
    setKtpFor(null);
    setRegOpen(false);
    pickMediator(m);
  };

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
    setItems((l) =>
      l.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, ...patch };
        return layout.itemPatch ? { ...next, ...layout.itemPatch(next, patch) } : next;
      }),
    );
  };
  /** Tambah baris. Item berkelompok: baris baru masuk ke grup `gid` (default grup terakhir) & mewarisi field grupnya. */
  const addItem = (focus = true, gid?: string) => {
    touch();
    setItems((l) => {
      const it = blankItem(itemFields);
      if (!grp) return [...l, it];
      const g = gid ?? l[l.length - 1]?._g ?? newGid();
      const src = l.find((x) => x._g === g);
      it._g = g;
      if (src) for (const k of grp.fields) it[k] = src[k];
      const last = l.map((x) => x._g).lastIndexOf(g);
      return last >= 0 ? [...l.slice(0, last + 1), it, ...l.slice(last + 1)] : [...l, it];
    });
    if (focus)
      setTimeout(() => {
        const rows = [...document.querySelectorAll<HTMLElement>(gid ? `[data-group="${gid}"] [data-item-row]` : '[data-item-row]')].filter((r) => r.offsetParent);
        rows[rows.length - 1]?.querySelector<HTMLElement>('input:not([disabled]),select')?.focus();
      }, 50);
  };
  /** Grup item (vendor) baru dengan satu baris kosong */
  const addGroup = () => {
    touch();
    const g = newGid();
    setItems((l) => [...l, { ...blankItem(itemFields), _g: g }]);
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-group="${g}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.querySelector<HTMLElement>('input:not([disabled])')?.focus();
    }, 60);
  };
  const delGroup = (g: string) => {
    const n = items.filter((x) => x._g === g).length;
    if (n > 1 && !confirm(`Hapus ${grp?.noun.toLowerCase() || 'grup'} ini beserta ${n} barisnya?`)) return;
    touch();
    setItems((l) => l.filter((x) => x._g !== g));
  };
  /** Ubah field grup: disalin ke semua baris dalam grup */
  const setGroup = (g: string, patch: Row) => {
    touch();
    setItems((l) => l.map((x) => (x._g === g ? { ...x, ...patch } : x)));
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

  /** Grup item menurut `_g`, urut sesuai kemunculan pertama (kosong bila modul tidak berkelompok) */
  const groups = useMemo(() => {
    if (!grp) return [] as { g: string; idxs: number[] }[];
    const order: string[] = [];
    const byG = new Map<string, number[]>();
    items.forEach((it, i) => {
      const g = String(it._g || '');
      if (!byG.has(g)) {
        byG.set(g, []);
        order.push(g);
      }
      byG.get(g)!.push(i);
    });
    return order.map((g) => ({ g, idxs: byG.get(g)! }));
  }, [items, grp]);

  // ---------- deteksi invoice ganda (Fee Mediator) ----------
  useEffect(() => {
    if (moduleKey !== 'mediator' || !loaded) return;
    const nos = items.map((i) => String(i.no_invoice || '').trim().toUpperCase()).filter(Boolean);
    if (!nos.length) return setDups([]);
    const local = invoiceLocalConflicts(items);
    setDups((d) => [...local, ...d.filter((x) => x.source === 'db' && nos.includes(String(x.no_invoice)))]);
    const t = setTimeout(() => {
      api
        .get('/tx/mediator/_check-invoice', { params: { no: [...new Set(nos)].join(','), exclude: editId || 0 } })
        .then((r) => setDups([...local, ...withRows(items, r.data.duplicates || [])]))
        .catch(() => setDups(local));
    }, 400);
    return () => clearTimeout(t);
  }, [items, moduleKey, loaded, editId]);
  const dupNos = new Set(dups.map((d) => String(d.no_invoice)));
  /** Cek ulang duplikasi langsung ke database sebelum menyimpan */
  const freshConflicts = async () => {
    const nos = [...new Set(items.map((i) => String(i.no_invoice || '').trim().toUpperCase()).filter(Boolean))];
    const local = invoiceLocalConflicts(items);
    if (!nos.length) return local;
    const r = await api.get('/tx/mediator/_check-invoice', { params: { no: nos.join(','), exclude: editId || 0 } });
    const all = [...local, ...withRows(items, r.data.duplicates || [])];
    setDups(all);
    return all;
  };

  // ---------- item ganda (Pengeluaran Bengkel: Item + Kategori sama harus 1 baris) ----------
  // Koreksi Super Admin atas dokumen lama tidak diblokir (sama dengan aturan server)
  const dupGroups = useMemo(() => (editMode === 'superadmin' ? [] : duplicateItemRows(mod, items)), [editMode, mod, items]);
  const dupSign = (rows: number[]) => JSON.stringify(rows.map((i) => [i, ...(mod.uniqueItemFields || []).map((f) => String(items[i]?.[f] ?? ''))]));
  useEffect(() => {
    if (dupProbe === null) return;
    setDupProbe(null);
    const rows = dupGroups.find((g) => g.includes(dupProbe));
    if (rows && dupSign(rows) !== dupDismissed.current) setDupRows(rows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dupProbe, dupGroups]);
  const closeDup = () => {
    if (dupRows) dupDismissed.current = dupSign(dupRows);
    setDupRows(null);
  };
  const mergeDup = () => {
    if (!dupRows) return;
    const next = mergeDuplicateItems(items, dupRows);
    touch();
    setItems(next);
    dupDismissed.current = '';
    toast.success(`${dupRows.length} baris digabung menjadi 1 baris`);
    // Masih ada item ganda lain: lanjutkan ke kelompok berikutnya
    setDupRows(duplicateItemRows(mod, next)[0] || null);
  };
  /** Cek ganda saat isian selesai (pindah kolom), bukan saat masih mengetik */
  const onItemBlur = (e: ReactFocusEvent, f: Field, idx: number) => {
    if (!mod.uniqueItemFields?.includes(f.name)) return;
    if (document.activeElement === e.target) return; // hanya pindah jendela / tab browser
    if ((e.relatedTarget as HTMLElement | null)?.closest('button')) return; // mis. klik hapus baris
    setDupProbe(idx);
  };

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
        for (const f of rowFields) if (f.required && !f.computed && empty(it[f.name])) e[`${i}:${f.name}`] = `${f.label} wajib diisi`;
      });
      // Field grup (mis. Vendor & Nomor APR) wajib diisi sesuai aturan field
      for (const { g, idxs } of groups) {
        const it = items[idxs[0]];
        for (const f of itemFields) {
          if (!groupFieldSet.has(f.name) || f.computed) continue;
          if (f.required && !String(it[f.name] ?? '').trim()) e[`g:${g}:${f.name}`] = `${f.label} wajib diisi`;
        }
      }
      // Aturan antar grup (Spare Part: vendor boleh punya beberapa Nomor APR, pasangan vendor + APR tidak boleh dobel)
      if (grp?.check) {
        const res = grp.check(groups.map(({ idxs }) => items[idxs[0]] || {}));
        res.forEach((r, i) => {
          const k = r && `g:${groups[i].g}:${r.field}`;
          if (r && k && !e[k]) e[k] = r.msg;
        });
      }
    }
    for (const rows of dupGroups)
      for (const i of rows.slice(1)) {
        const k = `${i}:${mod.uniqueItemFields![0]}`;
        if (!e[k]) e[k] = `Item dan Kategori sama dengan baris ${rows[0] + 1}, gabungkan jadi 1 baris`;
      }
    // Aturan tambahan per modul (mis. Promo Bengkel: urutan tanggal, diskon, Part Number ganda)
    if (layout.check) for (const [k, msg] of Object.entries(layout.check(header, items))) if (!e[k] && (k.includes(':') || isVisible(k))) e[k] = msg;
    return e;
  }, [cabangId, header, items, mod, itemFields, rowFields, groups, groupFieldSet, isRequired, layout, isVisible, dupGroups]);
  const errCount = Object.keys(errors).length;
  const showErr = (k: string) => (tried ? errors[k] : undefined);
  const badItemRows = new Set(Object.keys(errors).filter((k) => /^\d+:/.test(k)).map((k) => Number(k.split(':')[0])));
  const badGroups = new Set(Object.keys(errors).filter((k) => k.startsWith('g:')).map((k) => k.split(':')[1]));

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
      req += Math.max(items.length, 1) + groups.length;
      bad += errors.__items ? 1 : badItemRows.size + badGroups.size;
    }
    return { req, bad };
  };
  const states = layout.sections.map(sectionState);
  const reqTotal = states.reduce((s, x) => s + x.req, 0);
  const okTotal = states.reduce((s, x) => s + x.req - x.bad, 0);
  const pct = reqTotal ? Math.round((okTotal / reqTotal) * 100) : 100;
  const lacking = layout.sections.map((sec, i) => ({ s: sec, st: states[i] })).filter((x) => x.st.req > 0 && x.st.bad > 0);

  // ---------- simpan ----------
  const scrollTo = (sel: string) => setTimeout(() => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  /** Validasi berurutan Fee Mediator. Draft: cabang, mediator, duplikasi. Kirim: + KTP, alasan cash, baris, rekening. */
  const mediatorPreflight = async (submit: boolean) => {
    if (!cabangId) {
      setTried(true);
      toast.error('Pilih cabang penugasan terlebih dahulu');
      scrollTo('[data-section="gate"]');
      return false;
    }
    if (!selectedMed) {
      setTried(true);
      scrollTo('[data-section="gate"]');
      if (submit && medText.trim()) {
        toast.error('Mediator belum terdaftar di cabang ini, silakan registrasi');
        setRegOpen(true);
      } else toast.error('Pilih mediator yang terdaftar di cabang penugasan');
      return false;
    }
    if (submit && !ktpOk) {
      toast.error('Foto KTP/SIM mediator wajib diunggah');
      setKtpFor(selectedMed);
      return false;
    }
    if (submit && String(header.payment_method || '').toUpperCase() === 'CASH' && !String(header.alasan_cash || '').trim()) {
      setTried(true);
      toast.error('Alasan kenapa CASH wajib diisi');
      scrollTo('[data-section="pay"]');
      return false;
    }
    return true;
  };

  const save = async (submit: boolean) => {
    if (busy) return;
    if (isMed && !(await mediatorPreflight(submit && editMode !== 'superadmin'))) return;
    if (editMode === 'superadmin' && !editNote.trim()) {
      setNoteErr(true);
      toast.error('Isi alasan perubahan terlebih dahulu');
      setTimeout(() => document.getElementById('edit-note')?.focus(), 60);
      return;
    }
    if (submit && errCount) {
      setTried(true);
      if (dupGroups.length) {
        setDupRows(dupGroups[0]);
        return;
      }
      toast.error(`Masih ada ${errCount} isian yang perlu dilengkapi`);
      setTimeout(() => document.querySelector('[data-err="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
      return;
    }
    if (!submit && !cabangId) {
      setTried(true);
      toast.error('Pilih cabang terlebih dahulu');
      return;
    }
    setBusy(submit ? 'submit' : 'draft');
    try {
      if (isMed) {
        const c = await freshConflicts();
        if (c.length) {
          setConflicts(c);
          return;
        }
      }
      // Item berkelompok dikirim berurutan per grup (urutan cetak & detail)
      const ordered = grp ? groups.flatMap((x) => x.idxs.map((i) => items[i])) : items;
      const payload = { cabang_id: cabangId, header, items: ordered, submit, edit_notes: editNote };
      let id = editId || 0;
      if (editId) {
        await api.put(`/tx/${moduleKey}/${editId}`, payload);
        if (submit && !liveEdit) await api.post(`/tx/${moduleKey}/${editId}/submit`);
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
      if (submit && editMode !== 'superadmin') confetti();
      toast.success(
        editMode === 'superadmin'
          ? 'Perubahan tersimpan dan tercatat di riwayat'
          : editMode === 'resubmit'
            ? mod.autoSubmitApprove
              ? 'Pengajuan berhasil dikirim ulang ke approver'
              : 'Pengajuan berhasil dikirim ulang ke Kepala Bengkel'
            : submit
              ? 'Pengajuan berhasil dikirim'
              : 'Draft tersimpan',
      );
      refreshBadges();
      navigate(`${mod.path}?id=${id}`, { replace: true });
    } catch (e: any) {
      const data = e?.response?.data || {};
      if (data.code === 'DUPLICATE_INVOICE' && Array.isArray(data.conflicts)) {
        setConflicts(data.conflicts.map((c: Row) => (c.source === 'db' ? withRows(items, [c])[0] : c)));
      } else {
        if (data.code === 'KTP' && selectedMed) setKtpFor(selectedMed);
        toast.error(errMsg(e));
      }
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
        if (!mod.noDraft && !liveEdit) saveRef.current(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [mod.noDraft, liveEdit]);

  const leave = () => {
    if (dirty && !confirm('Perubahan yang belum disimpan ke server akan tetap tersimpan sementara di browser ini. Keluar dari halaman?')) return;
    navigate(editId ? `${mod.path}?id=${editId}` : mod.path);
  };
  /** Batal: buang isian form (termasuk simpanan sementara di browser) lalu kembali ke halaman sebelumnya. */
  const cancelForm = () => {
    if (dirty && !confirm('Batalkan pengajuan ini? Semua isian di form akan dihapus dan tidak bisa dikembalikan.')) return;
    try {
      localStorage.removeItem(storeKey);
    } catch {
      /* abaikan */
    }
    setDirty(false);
    setRestored(false);
    setHeader({});
    setItems([]);
    const canGoBack = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
    if (canGoBack) navigate(-1);
    else navigate(editId ? `${mod.path}?id=${editId}` : mod.path, { replace: true });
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
    { label: 'Anda', sub: 'mengajukan', active: true, par: false },
    // Tanpa approval Kabeng (autoSubmitApprove): tahap pengaju tidak ditampilkan, langsung approval paralel
    ...steps.filter((_, i) => !(mod.autoSubmitApprove && i === 0)).map((st, j, arr) => ({ st, i: j + steps.length - arr.length })).map(({ st, i }) => ({
      label: st.label,
      sub: mod.kabengAutoApprove && user?.role === 'KABENG' && st.status === 'WAITING_KABENG' ? 'otomatis (Anda)' : st.itemVerification ? 'verifikasi item' : i > 0 ? 'paralel' : '',
      active: false,
      // Setelah Kepala Bengkel, tahap berikutnya disetujui paralel (tanpa urutan)
      par: i > 0,
    })),
    { label: 'Selesai', sub: '', active: false, par: false },
  ];
  const titleVerb = editId ? 'Ubah' : 'Buat';

  // ---------- render bantu ----------
  const renderField = (name: string, span?: boolean): ReactNode => {
    if (name === '__cabang') {
      const err = showErr('__cabang');
      return (
        <FieldShell key={name} label="Cabang" required error={err} hint={editId ? 'Cabang tidak bisa diubah setelah dokumen dibuat' : undefined}>
          {cabangOptions.length === 1 && String(cabangOptions[0].id) === String(cabangId) ? (
            <div className="input flex items-center gap-2 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Lock className="h-3.5 w-3.5 text-slate-400" /> <span className="truncate">{cabangOptions[0].name}</span>
            </div>
          ) : (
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
          )}
        </FieldShell>
      );
    }
    const f = fieldByName[name];
    if (!f || !isVisible(name)) return null;
    // Nama Kepala Bengkel diisi server saat disimpan; di form baru belum ada nilainya
    if (name === 'kepala_bengkel' && empty(header[name])) return null;
    const err = showErr(name);
    if (isMed && name === 'payment_method') {
      const cur = String(header.payment_method || 'TRANSFER').toUpperCase();
      const opt = (v: string, title: string, sub: string, Icon: typeof Landmark) => (
        <button
          type="button"
          onClick={() => setH('payment_method', v)}
          className={cn(
            'flex flex-1 items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition',
            cur === v ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/20' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900',
          )}
        >
          <Icon className={cn('h-5 w-5', cur === v ? 'text-brand-700' : 'text-slate-400')} />
          <span>
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-xs text-slate-500">{sub}</span>
          </span>
        </button>
      );
      return (
        <FieldShell key={name} label={f.label} required className="sm:col-span-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            {opt('TRANSFER', 'TRANSFER', 'Ke rekening mediator (default)', Landmark)}
            {opt('CASH', 'CASH', 'Tunai, wajib isi alasan', Banknote)}
          </div>
        </FieldShell>
      );
    }
    const wide = span || f.type === 'textarea' || f.span === 2 || f.type === 'file';
    return (
      <FieldShell key={name} label={f.label} required={isRequired(f)} auto={f.computed} error={err} className={wide ? 'sm:col-span-2' : ''}>
        {f.type === 'file' && f.imageMaxKB ? (
          <PhotoDrop value={header[name]} onChange={(v) => setH(name, v)} maxFiles={f.maxFiles || 1} maxKB={f.imageMaxKB} invalid={!!err} />
        ) : f.type === 'file' ? (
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
            {...vendorCreate(f, null)}
          />
        )}
      </FieldShell>
    );
  };

  /** Lookup vendor: tombol "Tambah Vendor baru" di dropdown membuka popup registrasi vendor */
  const vendorCreate = (f: Field, idx: number | null, gid?: string) =>
    f.type === 'lookup' && f.lookup === 'vendors' && !f.computed
      ? { onCreate: (text: string) => setVendorReg({ field: f, idx, text, gid }), createLabel: 'Tambah Vendor baru' }
      : {};
  const onVendorSaved = (v: Row) => {
    if (!vendorReg) return;
    const { field, idx, gid } = vendorReg;
    const apply = gid ? (p: Row) => setGroup(gid, p) : idx === null ? patchH : (p: Row) => setI(idx, p);
    const p: Row = { [field.name]: v.id };
    for (const [dst, col] of Object.entries(field.fill || {})) p[dst] = v[col];
    apply(p);
    setVendorReg(null);
  };

  /** Lookup Part Number: bila part tidak ditemukan, tombol "Tambah item baru" membuka popup Master Spare Part */
  const partCreate = (f: Field, idx: number) =>
    f.type === 'lookup' && f.lookup === 'master_parts' && !f.computed && !!user && MASTERS.master_parts.writeRoles.includes(user.role)
      ? { onCreate: (text: string) => setPartReg({ field: f, idx, text }), createLabel: 'Tambah item baru', createIfMissing: true }
      : {};
  const onPartSaved = (row: Row) => {
    if (!partReg) return;
    const { field, idx } = partReg;
    pickFill(field.fill, row, (p) => setI(idx, { ...p, [field.name]: row.part_number }));
    setPartReg(null);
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
      <div data-err={err ? '1' : undefined} onBlur={(e) => onItemBlur(e, f, idx)} title={err ? err : dupErr ? 'Invoice sudah pernah diklaim' : undefined}>
        <FieldInput
          field={f}
          value={v}
          invalid={!!err || !!dupErr}
          onChange={(x) => setI(idx, { [f.name]: x })}
          onPick={(row) => {
            pickFill(f.fill, row, (p) => setI(idx, p));
            if (mod.uniqueItemFields?.includes(f.name)) setDupProbe(idx);
          }}
          {...vendorCreate(f, idx)}
          {...partCreate(f, idx)}
        />
        {!compact && err && <div className="mt-0.5 text-[11px] text-red-600">{err.endsWith('wajib diisi') ? 'Wajib diisi' : err}</div>}
        {!compact && dupErr && <div className="mt-0.5 text-[11px] text-red-600">Invoice sudah pernah diklaim</div>}
      </div>
    );
  };

  const rowActions = (idx: number) => (
    <div className="flex items-center justify-end gap-0.5">
      <IconBtn title="Duplikat baris" onClick={() => dupItem(idx)}>
        <Copy className="h-4 w-4" />
      </IconBtn>
      <IconBtn title="Hapus baris" danger onClick={() => delItem(idx)} disabled={grp ? items.filter((x) => x._g === items[idx]?._g).length === 1 : items.length === 1}>
        <Trash2 className="h-4 w-4" />
      </IconBtn>
    </div>
  );

  /** Grid (desktop) & kartu (HP) untuk baris `idxs`; `gid` = grup item (Enter di baris terakhir menambah baris ke grup ini) */
  const rowsView = (idxs: number[], gid?: string) => (
    <>
      {/* Grid baris (desktop) */}
      {useTable && (
        <div
          className={cn('hidden overflow-x-auto md:block', gid ? 'px-3 pt-3' : 'px-4 pt-4 sm:px-5')}
          onKeyDown={(e) => {
            const row = (e.target as HTMLElement).closest('[data-item-row]');
            if (e.key === 'Enter' && row && (e.target as HTMLElement).tagName === 'INPUT' && Number(row.getAttribute('data-item-row')) === idxs[idxs.length - 1]) {
              e.preventDefault();
              addItem(true, gid);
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
              {idxs.map((idx, pos) => {
                const it = items[idx];
                return (
                <tr
                  key={idx}
                  data-item-row={idx}
                  className={cn('bg-white transition-colors hover:bg-brand-50/40 dark:bg-slate-900 dark:hover:bg-slate-800/60', badItemRows.has(idx) && tried && '!bg-red-50/70 dark:!bg-red-900/10', it.is_approved === 0 && 'opacity-60')}
                >
                  <td className="border border-slate-200 px-1 text-center text-[11px] font-semibold text-slate-400 dark:border-slate-700">{pos + 1}</td>
                  {gridFields.map((f) => (
                    <td key={f.name} className="border border-slate-200 p-0.5 dark:border-slate-700">
                      {itemCell(f, it, idx, true)}
                    </td>
                  ))}
                  <td className="border border-slate-200 px-1 dark:border-slate-700">{rowActions(idx)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Kartu per baris (HP selalu; desktop untuk modul berkolom banyak) */}
      <div className={cn('space-y-3 md:hidden', gid ? 'p-3' : 'p-4 sm:p-5')}>
        {idxs.map((idx, pos) => {
          const it = items[idx];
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
                <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-100 px-1.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{pos + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{titleVal || <span className="font-normal text-slate-400">Baris baru</span>}</span>
                {sub !== undefined && <span className="whitespace-nowrap text-sm font-bold tabular-nums text-brand-700">{formatCurrency(sub)}</span>}
                {it.is_approved === 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">Ditolak approver</span>}
                {rowActions(idx)}
              </div>
              <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
                {rowFields.map((f) => (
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

    </>
  );

  /** Kepala grup: field grup (mis. Vendor & Nomor APR), subtotal grup, dan baris-barisnya */
  const groupField = (g: string, first: Row, name: string) => {
    const f = itemFields.find((x) => x.name === name);
    if (!f || f.computed) return null;
    const err = showErr(`g:${g}:${name}`);
    return (
      <div key={name} data-err={err ? '1' : undefined} className={cn('min-w-0', f.type === 'lookup' ? 'sm:flex-[2]' : 'sm:flex-1')}>
        <label className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-500">
          {f.label}
          {f.required && <span className="text-red-500">*</span>}
        </label>
        <FieldInput
          field={f}
          value={first[name]}
          invalid={!!err}
          onChange={(v) => {
            const clear = f.fill && empty(v) ? Object.fromEntries(Object.keys(f.fill).map((k) => [k, ''])) : {};
            setGroup(g, { [name]: v, ...clear });
          }}
          onPick={(row) => pickFill(f.fill, row, (p) => setGroup(g, p))}
          {...vendorCreate(f, null, g)}
        />
        {err && <div className="mt-0.5 text-[11px] text-red-600">{err}</div>}
      </div>
    );
  };
  const groupCard = (g: string, idxs: number[], gi: number) => {
    const first = items[idxs[0]] || {};
    const its = idxs.map((i) => computed.its[i] || {});
    const ok = its.filter((x) => x.is_approved !== 0);
    const tf = layout.itemTotalField;
    const subtotal = tf ? ok.reduce((t, x) => t + (Number(x[tf]) || 0), 0) : 0;
    const qty = ok.reduce((t, x) => t + (Number(x.qty) || 0), 0);
    const bad = tried && badGroups.has(g);
    return (
      <div
        key={g}
        data-group={g}
        className={cn('mx-4 mt-4 overflow-visible rounded-xl border bg-white shadow-sm sm:mx-5 dark:bg-slate-900', bad ? 'border-red-300 dark:border-red-800' : 'border-slate-200 dark:border-slate-800')}
      >
        <div className="flex flex-col gap-3 rounded-t-xl border-b border-slate-200 bg-gradient-to-r from-brand-50/80 to-white px-3 py-3 sm:flex-row sm:items-start sm:px-4 dark:border-slate-800 dark:from-brand-900/20 dark:to-slate-900">
          <div className="flex items-center gap-2 sm:mt-5">
            <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-brand-700 px-2 text-xs font-bold text-white">{gi + 1}</span>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 sm:hidden">{grp!.noun} {gi + 1}</span>
            <div className="ml-auto sm:hidden">
              <IconBtn title={`Hapus ${grp!.noun.toLowerCase()}`} danger onClick={() => delGroup(g)} disabled={groups.length === 1}>
                <Trash2 className="h-4 w-4" />
              </IconBtn>
            </div>
          </div>
          {grp!.fields.map((name) => groupField(g, first, name))}
          <div className="flex items-end justify-between gap-3 sm:block sm:min-w-[150px] sm:text-right">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Subtotal {grp!.noun}</div>
            <div className="text-right">
              <div className="text-base font-bold tabular-nums text-brand-700 dark:text-brand-200">{formatCurrency(subtotal)}</div>
              <div className="text-[11px] text-slate-500">
                {idxs.length} baris • {formatNumber(qty)} pcs
              </div>
            </div>
          </div>
          <div className="hidden sm:mt-5 sm:block">
            <IconBtn title={`Hapus ${grp!.noun.toLowerCase()}`} danger onClick={() => delGroup(g)} disabled={groups.length === 1}>
              <Trash2 className="h-4 w-4" />
            </IconBtn>
          </div>
        </div>
        {rowsView(idxs, g)}
        <div className="px-3 pb-3 pt-2">
          <button
            type="button"
            onClick={() => addItem(true, g)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah baris ke {String(first.supplier || '').trim() || `${grp!.noun.toLowerCase()} ${gi + 1}`}
            {String(first.nomor_apr || '').trim() ? ` (APR ${String(first.nomor_apr).trim().toUpperCase()})` : ''}
          </button>
        </div>
      </div>
    );
  };

  const itemsBlock = (
    <div>
      {dups.length > 0 && (
        <div className="mx-5 mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-900/20">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Terdeteksi nomor invoice ganda ({dups.length})</div>
            <ul className="mt-1 space-y-0.5 text-xs">
              {dups.map((d, i) => (
                <li key={i}>
                  <b className="font-mono">{d.no_invoice}</b>
                  {d.baris ? ` (baris ${d.baris})` : ''}
                  {d.source === 'form' ? ' diinput lebih dari 1 baris di form ini' : ` sudah dipakai di ${d.no_pengajuan}${d.nama_mediator ? ` • ${d.nama_mediator}` : ''}${d.cabang_name ? ` • ${d.cabang_name}` : ''}`}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {tried && errors.__items && <div className="mx-5 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" data-err="1">{errors.__items}</div>}

      {grp ? groups.map((x, gi) => groupCard(x.g, x.idxs, gi)) : rowsView(items.map((_, i) => i))}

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
          onClick={() => (grp ? addGroup() : addItem())}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white/60 py-2.5 text-sm font-medium text-slate-500 transition hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-700 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" /> {grp ? grp.addLabel : layout.addLabel || 'Tambah baris'}
        </button>
        {<p className="mt-2 hidden text-center text-[11px] text-slate-400 md:block">Tips: tekan Enter di baris terakhir untuk menambah baris baru • Ctrl+S simpan draft</p>}
      </div>
    </div>
  );

  const gateBlock = isMed ? (
    <MediatorGate
      cabangId={cabangId}
      cabangOptions={cabangOptions}
      cabangLocked={!!editId || cabangOptions.length <= 1}
      cabangError={showErr('__cabang')}
      onCabangChange={changeCabang}
      options={medOptions}
      loading={medLoading}
      selected={selectedMed}
      text={medText}
      onText={typeMediator}
      onPick={pickMediator}
      onRegister={() => setRegOpen(true)}
      onUploadKtp={() => selectedMed && setKtpFor(selectedMed)}
      mediatorError={tried && !selectedMed ? 'Pilih mediator yang terdaftar di cabang penugasan' : undefined}
      docNumber={docNumber}
    />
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
      <button
        type="button"
        onClick={cancelForm}
        disabled={!!busy}
        title="Batal: kosongkan form & kembali ke halaman sebelumnya"
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-red-800 dark:hover:bg-red-900/30 dark:hover:text-red-300"
      >
        <X className="h-4 w-4" />
        <span className={mobile ? 'hidden sm:inline' : ''}>Batal</span>
      </button>
      {!mod.noDraft && !liveEdit && (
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
        {editMode === 'superadmin' ? (
          <>
            <Save className="h-4 w-4" /> Simpan Perubahan
          </>
        ) : editMode === 'resubmit' ? (
          <>
            {mobile ? 'Kirim Ulang' : 'Simpan & Kirim Ulang'} <Send className="h-4 w-4" />
          </>
        ) : (
          <>
            Ajukan <ArrowRight className="h-4 w-4" />
          </>
        )}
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
          <span className="font-medium text-slate-700 dark:text-slate-300">{editId ? docNumber || 'Ubah Pengajuan' : 'Pengajuan Baru'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={leave} aria-label="Kembali" className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border sm:h-9 sm:w-9 sm:rounded-lg border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight sm:text-lg">
              {titleVerb} {mod.title}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                <span className={cn('h-1.5 w-1.5 rounded-full', liveEdit ? 'bg-amber-500' : 'bg-slate-400')} />{' '}
                {liveEdit ? STATUS_LABELS[docStatus] || docStatus : mod.noDraft && !editId ? 'Baru' : 'Draft'}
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
      {liveEdit && (
        <div
          className={cn(
            'mb-4 rounded-xl border px-4 py-3 text-sm',
            editMode === 'superadmin'
              ? 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-900/50 dark:bg-violet-900/20 dark:text-violet-100'
              : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/50 dark:bg-sky-900/20 dark:text-sky-100',
          )}
        >
          <div className="flex items-start gap-2">
            {editMode === 'superadmin' ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <Send className="mt-0.5 h-4 w-4 shrink-0" />}
            <div className="flex-1">
              {editMode === 'superadmin' ? (
                <>
                  <b>Mode koreksi Super Admin.</b> Status <b>{STATUS_LABELS[docStatus] || docStatus}</b> dan persetujuan yang sudah ada tidak
                  berubah. Item yang sudah ditolak approver tetap ditolak, total dihitung ulang, dan perubahan dicatat di riwayat persetujuan.
                </>
              ) : mod.autoSubmitApprove ? (
                <>
                  <b>Ubah & kirim ulang.</b> Setelah disimpan, pengajuan langsung dikirim ulang ke semua approver (persetujuan sebelumnya
                  diulang dari awal) dan tercatat di riwayat.
                </>
              ) : (
                <>
                  <b>Pengajuan belum ditandatangani Kepala Bengkel.</b> Setelah disimpan, pengajuan dikirim ulang ke Kepala Bengkel
                  {docStatus === 'REJECTED' ? ' (status Ditolak kembali menjadi Menunggu Kabeng)' : ''} dan tercatat di riwayat.
                </>
              )}
              <label htmlFor="edit-note" className="mt-2 block text-xs font-semibold">
                Alasan perubahan {editMode === 'superadmin' ? <span className="text-red-600">*</span> : <span className="font-normal opacity-70">(opsional)</span>}
              </label>
              <input
                id="edit-note"
                className={cn('input mt-1 bg-white dark:bg-slate-900', noteErr && !editNote.trim() && 'border-red-400 ring-1 ring-red-300')}
                placeholder={editMode === 'superadmin' ? 'mis. Koreksi nominal sesuai nota asli' : 'mis. Perbaikan nominal sesuai arahan Kabeng'}
                value={editNote}
                maxLength={300}
                onChange={(e) => setEditNote(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}
      {blocker && blockers.length > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>Pengajuan baru belum bisa dikirim.</b> Isi dulu <b>{blocker.field}</b> untuk {blocker.noun} {cabang?.name ? `cabang ${cabang.name} ` : ''}yang sudah{' '}
            {blocker.state} berikut (buka detail, isi, lalu Simpan):
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {blockers.map((x) => (
                <Link key={x.id} to={`${mod.path}?id=${x.id}`} className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100 dark:bg-slate-900 dark:text-red-300 dark:ring-red-900">
                  {x.no_pengajuan}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      {liveEdit && docStatus === 'REJECTED' && header.rejection_reason && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>Alasan ditolak:</b> {header.rejection_reason}
          </div>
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
          {(() => {
          const renderSection = (s: FormSection, i: number) => {
            const st = states[i];
            const done = st.req > 0 && st.bad === 0;
            return (
              <section key={s.key} data-section={s.key} className="flex flex-col overflow-visible rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
                  <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold', done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-200')}>
                    {done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold leading-tight">{s.title}</h2>
                    {s.desc && <p className="text-xs text-slate-500">{s.items ? `${grp ? `${groups.length} ${grp.noun.toLowerCase()} • ` : ''}${items.length} baris • ${s.desc}` : s.desc}</p>}
                  </div>
                  {s.items ? (
                    <button type="button" onClick={() => (grp ? addGroup() : addItem())} className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 dark:bg-brand-900/30 dark:text-brand-200">
                      <Plus className="h-3.5 w-3.5" />{' '}
                      {grp ? (
                        <>
                          <span className="sm:hidden">{grp.noun}</span>
                          <span className="hidden sm:inline">{grp.addLabel}</span>
                        </>
                      ) : (
                        layout.addLabel || 'Tambah'
                      )}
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
                  <div className="flex-1 rounded-b-2xl bg-slate-100 p-4 sm:p-5 dark:bg-slate-950/60">
                    {s.gate ? (
                      gateBlock
                    ) : (
                      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">{(s.fields || []).map((name) => renderField(name))}</div>
                    )}
                    {isMed && s.key === 'pay' && String(header.payment_method || '').toUpperCase() !== 'CASH' && selectedMed && !selectedMed.rekening_nomor && (
                      <p className="mt-3 text-xs text-slate-500">Rekening belum ada di Master Mediator, isi manual di atas.</p>
                    )}
                    {s.kpi && kpi}
                  </div>
                )}
              </section>
            );
          };
          /** Bagian `half` yang berurutan dibuat berdampingan 2 kolom di desktop */
          const renderList = (list: FormSection[], offset: number) => {
            const out: ReactNode[] = [];
            for (let j = 0; j < list.length; j++) {
              if (list[j].half && list[j + 1]?.half) {
                const group: ReactNode[] = [];
                const start = j;
                while (j < list.length && list[j].half) group.push(renderSection(list[j], offset + j++));
                j--;
                out.push(
                  <div key={`half-${list[start].key}`} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {group}
                  </div>,
                );
              } else out.push(renderSection(list[j], offset + j));
            }
            return out;
          };
          const gateIdx = layout.sections.findIndex((x) => x.gate);
          if (gateIdx < 0) return renderList(layout.sections, 0);
          const locked = !mediatorOk;
          return (
            <>
              {layout.sections.slice(0, gateIdx + 1).map((x, i) => renderSection(x, i))}
              <div className="relative">
                <div className={cn('space-y-5 transition', locked && 'pointer-events-none select-none blur-[3px] opacity-60')} inert={locked || undefined} aria-hidden={locked || undefined}>
                  {renderList(layout.sections.slice(gateIdx + 1), gateIdx + 1)}
                </div>
                {locked && (
                  <div className="absolute inset-0 z-10 flex items-start justify-center rounded-2xl bg-white/40 pt-16 backdrop-blur-[1px] dark:bg-slate-950/40">
                    <div className="mx-4 flex max-w-md items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-900/30">
                        <Lock className="h-5 w-5" />
                      </div>
                      <div className="text-sm">
                        <div className="font-semibold">Form terkunci</div>
                        {selectedMed && !ktpOk ? (
                          <p className="text-slate-500">
                            Foto KTP/SIM mediator <b>{selectedMed.nama}</b> belum diunggah.{' '}
                            <button type="button" onClick={() => setKtpFor(selectedMed)} className="font-semibold text-brand-700 hover:underline">
                              Unggah KTP/SIM
                            </button>{' '}
                            untuk melanjutkan pengisian.
                          </p>
                        ) : (
                          <p className="text-slate-500">
                            {!cabangId ? 'Pilih cabang penugasan, lalu pilih' : 'Pilih'} mediator yang terdaftar di cabang ini (atau daftarkan mediator baru) untuk melanjutkan pengisian.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          );
          })()}
      </div>

      {/* Footer melayang: total, kelengkapan, alur persetujuan & aksi */}
      <div className="no-print fixed inset-x-0 bottom-0 z-30 lg:sticky lg:-bottom-5 lg:-mx-5 lg:-mb-5 lg:mt-6">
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
                    {i < arr.length - 1 && (x.par && arr[i + 1].par ? <span className="mx-1 font-bold text-slate-400">+</span> : <ArrowRight className="mx-1 h-3.5 w-3.5 shrink-0 text-slate-300" />)}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3 border-t border-slate-200 bg-white/95 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] shadow-[0_-6px_20px_rgba(15,23,42,.08)] backdrop-blur sm:px-5 lg:pb-2 dark:border-slate-800 dark:bg-slate-900/95">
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
                  {i < arr.length - 1 && (x.par && arr[i + 1].par ? <span className="mx-0.5 font-bold text-slate-400">+</span> : <ArrowRight className="mx-0.5 h-3 w-3 shrink-0 text-slate-300" />)}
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

      {mod.uniqueItemFields && (
        <DuplicateItemModal rows={dupRows} items={items} itemFields={itemFields} onChange={setI} onClose={closeDup} onMerge={mergeDup} />
      )}
      <PartRegisterModal open={!!partReg} initialPartNumber={partReg?.text || ''} onClose={() => setPartReg(null)} onSaved={onPartSaved} />
      <VendorRegisterModal
        open={!!vendorReg}
        initialName={vendorReg?.text || ''}
        cabangId={cabangId}
        cabangName={cabang?.name}
        onClose={() => setVendorReg(null)}
        onSaved={onVendorSaved}
      />
      {isMed && (
        <>
          <KtpUploadModal mediator={ktpFor} onClose={() => setKtpFor(null)} onSaved={onMediatorSaved} />
          <MediatorRegisterModal
            open={regOpen}
            initialName={medText}
            cabangId={cabangId}
            cabangName={cabang?.name}
            onClose={() => setRegOpen(false)}
            onSaved={onMediatorSaved}
          />
          <DuplicateConflictModal conflicts={conflicts} onClose={() => setConflicts(null)} />
        </>
      )}
    </div>
  );
}

/** Nomor invoice yang diinput lebih dari satu baris di form ini */
function invoiceLocalConflicts(items: Row[]) {
  const rows = new Map<string, number[]>();
  items.forEach((it, i) => {
    const no = String(it.no_invoice || '').trim().toUpperCase();
    if (no) rows.set(no, [...(rows.get(no) || []), i + 1]);
  });
  return [...rows].filter(([, r]) => r.length > 1).map(([no, r]) => ({ source: 'form', no_invoice: no, baris: r.join(', '), no_pengajuan: 'Duplikat di form ini' }));
}
/** Lengkapi hasil cek database dengan nomor baris di form */
function withRows(items: Row[], found: Row[]) {
  return found.map((f) => {
    const no = String(f.no_invoice || '').trim().toUpperCase();
    const baris = items.map((it, i) => (String(it.no_invoice || '').trim().toUpperCase() === no ? i + 1 : 0)).filter(Boolean);
    return { ...f, source: 'db', no_invoice: no, baris: baris.join(', ') };
  });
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

/** Unggah foto saja (multi), tiap foto dikompres otomatis hingga maxKB. Nilai = URL dipisah baris baru. */
function PhotoDrop({ value, onChange, maxFiles, maxKB, invalid }: { value: any; onChange: (v: string) => void; maxFiles: number; maxKB: number; invalid?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const urls = fileUrls(value);
  const latest = useRef(urls);
  latest.current = urls;
  const left = maxFiles - urls.length - busy;
  const add = async (list?: FileList | File[] | null) => {
    const files = Array.from(list || []);
    if (!files.length) return;
    const room = maxFiles - latest.current.length - busy;
    if (room <= 0) return toast.error(`Maksimal ${maxFiles} foto`);
    if (files.length > room) toast.error(`Maksimal ${maxFiles} foto, hanya ${room} foto pertama yang diunggah`);
    const take = files.slice(0, room);
    setBusy((b) => b + take.length);
    for (const f of take) {
      try {
        const small = await compressImage(f, maxKB * 1000);
        const url = await uploadFile(small);
        latest.current = [...latest.current, url];
        onChange(latest.current.join('\n'));
      } catch (e) {
        toast.error(errMsg(e));
      } finally {
        setBusy((b) => b - 1);
      }
    }
  };
  const remove = (u: string) => onChange(urls.filter((x) => x !== u).join('\n'));
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {urls.map((u, i) => (
          <div key={u} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <AttachmentLink href={u} group={urls} title="Foto Lampiran" className="block h-full w-full cursor-zoom-in">
              <img src={u} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
            </AttachmentLink>
            <span className="absolute left-1.5 top-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">Foto {i + 1}</span>
            <button
              type="button"
              title="Hapus foto"
              onClick={() => remove(u)}
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-red-600 shadow hover:bg-white dark:bg-slate-900/90"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {Array.from({ length: busy }).map((_, i) => (
          <div key={`busy-${i}`} className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            Mengompres…
          </div>
        ))}
        {left > 0 && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              add(e.dataTransfer.files);
            }}
            className={cn(
              'flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-2 text-center text-xs transition',
              over ? 'border-brand-400 bg-brand-50 dark:bg-brand-900/20' : invalid ? 'border-red-300 bg-red-50/50 dark:border-red-900 dark:bg-red-900/10' : 'border-slate-300 bg-slate-50 hover:border-brand-300 dark:border-slate-700 dark:bg-slate-800/40',
            )}
          >
            <Camera className="h-6 w-6 text-slate-400" />
            <span className="font-semibold text-brand-700">{urls.length ? 'Tambah foto' : 'Pilih / ambil foto'}</span>
            <span className="text-slate-400">sisa {left} dari {maxFiles}</span>
            <input
              type="file"
              accept="image/*"
              multiple={left > 1}
              className="hidden"
              onChange={(e) => {
                add(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Foto saja (JPG/PNG/WEBP), maksimal {maxFiles} foto. Setiap foto dikompres otomatis hingga &lt;{maxKB} KB.
      </p>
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
    if (!f.type.startsWith('image/') && f.size > 5 * 1024 * 1024) return toast.error('Ukuran file PDF maksimal 5 MB');
    setBusy(true);
    try {
      onChange(await uploadAttachment(f));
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
        {isImg ? (
          <AttachmentLink href={value} className="shrink-0 cursor-zoom-in">
            <img src={value} alt="" className="h-12 w-12 rounded-lg object-cover" />
          </AttachmentLink>
        ) : (
          <FileText className="h-10 w-10 text-slate-400" />
        )}
        <AttachmentLink href={value} className="min-w-0 flex-1 truncate text-sm font-medium text-brand-700 hover:underline">
          {String(value).split('/').pop()}
        </AttachmentLink>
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
        {busy ? 'Mengompres & mengunggah…' : (
          <>
            Tarik file ke sini atau <span className="font-semibold text-brand-700">pilih file</span>
          </>
        )}
      </span>
      {!compact && <span className="text-xs text-slate-400">Foto dikompres otomatis &lt;150 KB • PDF maks 5 MB</span>}
      <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </label>
  );
}
