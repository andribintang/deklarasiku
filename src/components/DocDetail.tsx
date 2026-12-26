import { Fragment, useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, MessageCircle, Pencil, Printer, Receipt, RotateCcw, Send, Trash2, Undo2, X } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatCurrency } from '../lib/utils';
import { groupItems, PARALLEL_STATUS, ROLLBACK_MAX_DAYS, todayWIB, type ModuleDef } from '../../shared/config';
import { FORM_LAYOUTS } from '../lib/formLayout';
import { displayValue, useLookup } from './FieldInput';
import { Button, confetti, Modal, Spinner, useToast } from './ui';
import { refreshBadges } from './Shell';
import { ApprovalStepper, CopyBtn, copyText, DocHero, HistoryTimeline, InfoSections, ModuleHighlights, SectionTitle } from './DocSummary';

const ACTION_LABEL: Record<string, string> = {
  CREATE: 'Membuat draft',
  SUBMIT: 'Mengajukan',
  RESUBMIT: 'Mengubah & mengirim ulang',
  EDIT: 'Mengoreksi data (Super Admin)',
  APPROVE: 'Menyetujui',
  REJECT: 'Menolak',
  REVISION: 'Meminta revisi',
  ROLLBACK: 'Rollback status',
  DELETE: 'Menghapus',
  REPLACEMENT: 'Input invoice pengganti',
  GOOD_RECEIVED: 'Input No. Good Received',
  PROMO_RESULT: 'Input Actual UE',
  PAYMENT: 'Input tanggal bayar',
  AUTO_FINISH: 'Selesai otomatis (alur approval diperbarui)',
};

/** Sorotan No. Invoice (Cancel Invoice): satu kolom, dipisah "&", tombol salin per nomor. */
function InvoiceHighlight({ numbers }: { numbers: string[] }) {
  const toast = useToast();
  const [copied, setCopied] = useState('');
  const copy = async (no: string) => {
    if (await copyText(no)) {
      setCopied(no);
      toast.success(`No. Invoice ${no} disalin`);
      setTimeout(() => setCopied((c) => (c === no ? '' : c)), 1500);
    } else toast.error('Gagal menyalin, salin manual');
  };
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-700/60 dark:bg-amber-950/30">
      <div className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
        No. Invoice yang dibatalkan
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        {numbers.map((no, i) => (
          <span key={no + i} className="flex items-center gap-2">
            {i > 0 && <span className="text-lg font-bold text-amber-500">&amp;</span>}
            <span className="font-mono text-lg font-bold tracking-wide text-slate-900 sm:text-xl dark:text-white">{no}</span>
            <button
              type="button"
              onClick={() => copy(no)}
              title={`Salin ${no}`}
              aria-label={`Salin nomor invoice ${no}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-300 bg-white text-amber-700 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-slate-800"
            >
              {copied === no ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function LookupCell({ f, v }: { f: any; v: any }) {
  const rows = useLookup(f.type === 'lookup' ? f.lookup : undefined);
  return <>{displayValue(f, v, rows)}</>;
}

export default function DocDetail({
  mod,
  id,
  onClose,
  onEdit,
  onChanged,
}: {
  mod: ModuleDef;
  id: number | null;
  onClose: () => void;
  onEdit: (id: number) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  // Verifikasi item Kepala Bengkel: 'ok' = dicentang, 'del' = dihapus dari pengajuan, kosong = belum dicentang
  const [itemDec, setItemDec] = useState<Record<string, 'ok' | 'del'>>({});
  const [replacement, setReplacement] = useState('');
  const [goodReceived, setGoodReceived] = useState<string | null>(null);
  const [actualUe, setActualUe] = useState<string | null>(null);
  const [paidAt, setPaidAt] = useState<string | null>(null);
  const [waOpen, setWaOpen] = useState(false);
  const [wa, setWa] = useState({ to: '', message: '' });
  const [waList, setWaList] = useState<{ mode: string; recipients: any[] } | null>(null);
  const [waManual, setWaManual] = useState(false);

  const openWa = () => {
    if (!data) return;
    const d = data.doc;
    setWa({ to: '', message: `Mohon cek ${mod.title} No. ${d[mod.numberField]} (${d.cabang_name}) - status ${d.status}. ${location.origin}${mod.path}?id=${d.id}` });
    setWaList(null);
    setWaManual(false);
    setWaOpen(true);
    api
      .get(`/tx/${mod.key}/${d.id}/wa-recipients`)
      .then((r) => {
        setWaList(r.data);
        const first = r.data.recipients.find((x: any) => x.phone);
        if (first) setWa((w) => ({ ...w, to: first.phone }));
        else setWaManual(true);
      })
      .catch(() => {
        setWaList({ mode: '', recipients: [] });
        setWaManual(true);
      });
  };

  const load = () => {
    if (!id) return;
    setData(null);
    api
      .get(`/tx/${mod.key}/${id}`)
      .then((r) => {
        setData(r.data);
        setItemDec({}); // default: semua item belum dicentang
        setNotes('');
      })
      .catch((e) => {
        toast.error(errMsg(e));
        onClose();
      });
  };
  useEffect(load, [id, mod.key]);
  useEffect(() => {
    setGoodReceived(null);
    setActualUe(null);
    setPaidAt(null);
  }, [id]);

  const act = async (action: string, body: any = {}) => {
    if ((action === 'reject' || action === 'revision') && !notes.trim()) {
      toast.error(action === 'reject' ? 'Isi alasan penolakan di kolom catatan' : 'Isi catatan revisi');
      return;
    }
    if (action === 'delete' && !confirm('Hapus dokumen ini?')) return;
    if (action === 'rollback' && !confirm('Kembalikan status dokumen ke tahap sebelumnya?')) return;
    setBusy(action);
    try {
      if (action === 'delete') await api.delete(`/tx/${mod.key}/${id}`);
      else {
        const r = await api.post(`/tx/${mod.key}/${id}/${action}`, { notes, ...body });
        if (action === 'approve') {
          confetti();
          if (r.data.waiting?.length) toast.success(`Disetujui. Menunggu: ${r.data.waiting.join(', ')}`);
          else toast.success('Dokumen disetujui');
        } else toast.success('Berhasil');
      }
      refreshBadges();
      onChanged();
      if (action === 'delete') onClose();
      else load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  if (!id) return null;
  const doc = data?.doc;
  const p = data?.permissions || {};
  const isParallel = doc?.status === PARALLEL_STATUS;
  const approvals: string[] = doc?.parallel_approvals || [];
  const verifying = !!(p.itemVerification && mod.itemFields);
  const items: any[] = data?.items || [];
  const pendingItems = verifying ? items.filter((it) => !itemDec[it.id]) : [];
  const keptItems = verifying ? items.filter((it) => itemDec[it.id] !== 'del') : [];
  // Saat verifikasi, total & turunannya dihitung ulang langsung (item yang dihapus tidak dihitung)
  let shown: any = doc;
  if (doc && verifying && mod.compute) {
    shown = { ...doc };
    mod.compute(shown, items.map((it) => ({ ...it, is_approved: itemDec[it.id] === 'del' ? 0 : 1 })));
  }

  const approve = () => {
    if (!verifying) return act('approve');
    if (pendingItems.length) {
      toast.error(`Masih ada ${pendingItems.length} item yang belum dicentang. Centang semua item atau hapus item yang tidak disetujui.`);
      return;
    }
    if (!keptItems.length) {
      toast.error('Minimal satu item harus disetujui');
      return;
    }
    act('approve', { item_approvals: Object.fromEntries(items.map((it) => [it.id, itemDec[it.id] === 'ok'])) });
  };
  const setDec = (id: any, v: 'ok' | 'del' | undefined) =>
    setItemDec((cur) => {
      const next = { ...cur };
      if (v) next[id] = v;
      else delete next[id];
      return next;
    });
  // Item berkelompok (Spare Part per vendor): kolom grup tampil di baris judul grup, bukan per baris
  const grp = mod.itemGroup;
  const tableFields = (mod.itemFields || []).filter((f) => !grp?.fields.includes(f.name));
  const itemGroups = groupItems(mod, items);
  const totalKey = FORM_LAYOUTS[mod.key]?.itemTotalField;
  const isKept = (it: any) => (verifying ? itemDec[it.id] !== 'del' : !!Number(it.is_approved ?? 1));
  const allChecked = verifying && items.length > 0 && keptItems.length > 0 && keptItems.every((it) => itemDec[it.id] === 'ok');

  const actionBar = data ? (
      <>
        {p.canDelete && (
          <Button variant="ghost" className="text-red-600" loading={busy === 'delete'} onClick={() => act('delete')}>
            <Trash2 className="h-4 w-4" /> Hapus
          </Button>
        )}
        <Button variant="secondary" onClick={openWa}>
          <MessageCircle className="h-4 w-4" /> Kirim WA
        </Button>
        <Button variant="secondary" onClick={() => window.open(`/print/${mod.key}/${doc.id}`, '_blank')}>
          <Printer className="h-4 w-4" /> Cetak
        </Button>
        {mod.key === 'mediator' && (
          <Button variant="secondary" onClick={() => window.open(`/print/${mod.key}/${doc.id}?doc=kwitansi`, '_blank')}>
            <Receipt className="h-4 w-4" /> Kwitansi
          </Button>
        )}
        {p.canRollback && (
          <Button variant="warning" loading={busy === 'rollback'} onClick={() => act('rollback')} title={`Maks. ${ROLLBACK_MAX_DAYS} hari`}>
            <Undo2 className="h-4 w-4" /> Rollback
          </Button>
        )}
        {p.canEdit && (
          <Button
            variant="secondary"
            onClick={() => onEdit(doc.id)}
            title={
              p.editMode === 'resubmit'
                ? mod.autoSubmitApprove
                  ? 'Ubah lalu kirim ulang ke approver'
                  : 'Belum ditandatangani Kepala Bengkel: ubah lalu kirim ulang'
                : p.editMode === 'superadmin' && doc.status !== 'DRAFT'
                  ? 'Koreksi Super Admin: status & persetujuan tetap, perubahan dicatat'
                  : undefined
            }
          >
            <Pencil className="h-4 w-4" />{' '}
            {p.editMode === 'resubmit' ? 'Ubah & Kirim Ulang' : p.editMode === 'superadmin' && doc.status !== 'DRAFT' ? 'Koreksi Data' : 'Ubah'}
          </Button>
        )}
        {p.canSubmit && (
          <Button loading={busy === 'submit'} onClick={() => act('submit')}>
            <Send className="h-4 w-4" /> Ajukan
          </Button>
        )}
        {p.canApprove && (
          <>
            <Button variant="danger" loading={busy === 'reject'} onClick={() => act('reject')}>
              <X className="h-4 w-4" /> Tolak
            </Button>
            {!mod.noDraft && (
              <Button variant="warning" loading={busy === 'revision'} onClick={() => act('revision')}>
                <RotateCcw className="h-4 w-4" /> Revisi
              </Button>
            )}
            <Button variant="success" loading={busy === 'approve'} onClick={approve}>
              <Check className="h-4 w-4" /> Setujui{p.approveAs?.length && isParallel ? ` sbg ${p.approveAs.join(' & ')}` : ''}
            </Button>
          </>
        )}
      </>
  ) : null;

  return (
    <Modal open={!!id} onClose={onClose} size="xl" footer={actionBar} title={doc ? `${mod.shortTitle} • ${doc[mod.numberField]}` : 'Memuat...'}>
      {!data ? (
        <Spinner />
      ) : (
        <div className="space-y-5">
          <DocHero mod={mod} doc={shown} />
          {doc.rejection_reason && doc.status === 'REJECTED' && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"><b>Alasan ditolak:</b> {doc.rejection_reason}</div>
          )}
          {doc.revision_notes && doc.status === 'DRAFT' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"><b>Catatan revisi:</b> {doc.revision_notes}</div>
          )}

          <ApprovalStepper data={data} mod={mod} />

          {mod.key === 'cancel_invoice' && (
            <InvoiceHighlight
              numbers={[doc.no_invoice, doc.no_invoice_2].map((x) => String(x ?? '').trim()).filter(Boolean)}
            />
          )}

          <ModuleHighlights mod={mod} data={{ ...data, doc: shown }} />

          {p.canSetGoodReceived && (
            <div className={cn('rounded-lg border p-3', doc.no_good_received ? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30' : 'border-amber-300 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-900/20')}>
              <label className="label">No. Good Received</label>
              {!doc.no_good_received && (
                <p className="mb-2 text-xs text-amber-800 dark:text-amber-200">
                  Pengajuan sudah disetujui. Isi No. Good Received; selama belum diisi, cabang tidak bisa membuat pengajuan Input Stok baru.
                </p>
              )}
              <div className="flex gap-2">
                <input
                  className="input font-mono"
                  placeholder="Ketik No. Good Received"
                  maxLength={100}
                  value={goodReceived ?? doc.no_good_received ?? ''}
                  onChange={(e) => setGoodReceived(e.target.value.toUpperCase())}
                />
                <Button
                  loading={busy === 'good-received'}
                  disabled={!(goodReceived ?? doc.no_good_received ?? '').trim() || (goodReceived ?? doc.no_good_received) === doc.no_good_received}
                  onClick={() => act('good-received', { no_good_received: goodReceived })}
                >
                  Simpan
                </Button>
              </div>
            </div>
          )}


          {p.canSetPromoResult && (
            <div className={cn('rounded-lg border p-3', doc.actual_ue !== null ? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30' : 'border-amber-300 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-900/20')}>
              <label className="label" htmlFor="actual-ue">Actual UE dari Promosi (Unit)</label>
              {doc.actual_ue === null && (
                <p className="mb-2 text-xs text-amber-800 dark:text-amber-200">
                  Masa berlaku promo sudah berakhir. Isi jumlah unit yang datang karena promo ini (0 bila tidak ada). Selama belum diisi, cabang tidak bisa membuat promo baru.
                </p>
              )}
              <div className="flex gap-2">
                <input
                  id="actual-ue"
                  className="input"
                  inputMode="numeric"
                  placeholder={`Target ${Number(doc.target_ue) || 0} unit`}
                  maxLength={7}
                  value={actualUe ?? (doc.actual_ue === null ? '' : String(Number(doc.actual_ue)))}
                  onChange={(e) => setActualUe(e.target.value.replace(/\D/g, ''))}
                />
                <Button
                  loading={busy === 'promo-result'}
                  disabled={!actualUe || (doc.actual_ue !== null && Number(actualUe) === Number(doc.actual_ue))}
                  onClick={() => act('promo-result', { actual_ue: actualUe })}
                >
                  Simpan
                </Button>
              </div>
            </div>
          )}

          {p.canSetPayment && (
            <div className={cn('rounded-lg border p-3', doc.tanggal_bayar ? 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/30' : 'border-amber-300 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-900/20')}>
              <label className="label" htmlFor="tanggal-bayar">Tanggal Bayar</label>
              <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                {doc.tanggal_bayar ? 'Salah isi? Ganti tanggalnya, atau kosongkan untuk mengembalikan ke belum dibayar.' : 'Isi setelah fee dibayarkan ke mediator.'}
              </p>
              <div className="flex gap-2">
                <input
                  id="tanggal-bayar"
                  type="date"
                  className="input"
                  min={String(doc.tanggal || '').slice(0, 10)}
                  max={todayWIB()}
                  value={paidAt ?? String(doc.tanggal_bayar || '').slice(0, 10)}
                  onChange={(e) => setPaidAt(e.target.value)}
                />
                <Button
                  loading={busy === 'payment'}
                  disabled={paidAt === null || paidAt === String(doc.tanggal_bayar || '').slice(0, 10)}
                  onClick={() => act('payment', { tanggal_bayar: paidAt })}
                >
                  Simpan
                </Button>
              </div>
            </div>
          )}

          <InfoSections mod={mod} doc={shown} />

          {mod.itemFields && (
            <div>
              <h4 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                {mod.itemTitle}
                {verifying && <span className="ml-2 text-xs font-normal text-amber-600">Centang setiap item yang disetujui, atau hapus item yang tidak disetujui</span>}
              </h4>
              {verifying && (
                <div
                  className={cn(
                    'mb-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs',
                    pendingItems.length ? 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300',
                  )}
                >
                  {pendingItems.length ? <Clock className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  <span>
                    {items.length - pendingItems.length - (items.length - keptItems.length)} dari {keptItems.length} item dicentang
                    {items.length - keptItems.length > 0 && ` • ${items.length - keptItems.length} item dihapus`}
                    {pendingItems.length > 0 && ' • semua item wajib dicentang sebelum disetujui'}
                  </span>
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>
                        {verifying ? (
                          <label className="flex items-center gap-1.5" title="Centang semua item">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-emerald-600"
                              checked={allChecked}
                              onChange={(e) => setItemDec((cur) => Object.fromEntries(items.map((it) => [it.id, cur[it.id] === 'del' ? 'del' : e.target.checked ? 'ok' : undefined]).filter(([, v]) => v)))}
                            />
                            Setuju
                          </label>
                        ) : (
                          '#'
                        )}
                      </th>
                      {tableFields.map((f) => <th key={f.name}>{f.label}</th>)}
                      {verifying && <th className="text-center">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {itemGroups.map((g, gi) => (
                      <Fragment key={g.key}>
                        {grp && (
                          <tr className="bg-brand-50/70 dark:bg-brand-900/20">
                            <td colSpan={tableFields.length + 1 + (verifying ? 1 : 0)} className="!py-2">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-brand-700 px-1.5 text-[11px] font-bold text-white">{gi + 1}</span>
                                <span className="font-semibold">{grp.title(g.first)}</span>
                                <span className="rounded-full bg-white px-2 py-0.5 font-mono text-xs font-semibold text-brand-800 ring-1 ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-800">{grp.sub(g.first)}</span>
                                {totalKey && (
                                  <span className="text-xs text-slate-500">
                                    Subtotal{' '}
                                    <b className="tabular-nums text-slate-800 dark:text-slate-100">
                                      {formatCurrency(g.rows.filter((r) => isKept(r.it)).reduce((t, r) => t + (Number(r.it[totalKey]) || 0), 0))}
                                    </b>
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                    {g.rows.map(({ it }, idx: number) => {
                      const dec = itemDec[it.id];
                      const struck = verifying ? dec === 'del' : !it.is_approved;
                      return (
                        <tr key={it.id} className={cn(verifying && !dec && 'bg-amber-50/60 dark:bg-amber-900/10', verifying && dec === 'ok' && 'bg-emerald-50/50 dark:bg-emerald-900/10')}>
                          <td className={cn(struck && 'line-through opacity-50')}>
                            {verifying ? (
                              dec === 'del' ? (
                                <span className="text-xs font-semibold text-red-600 no-underline">Dihapus</span>
                              ) : (
                                <label className="flex items-center gap-1.5">
                                  <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={dec === 'ok'} onChange={(e) => setDec(it.id, e.target.checked ? 'ok' : undefined)} />
                                  <span className="text-xs text-slate-500">{idx + 1}</span>
                                </label>
                              )
                            ) : (
                              idx + 1
                            )}
                          </td>
                          {tableFields.map((f) => (
                            <td key={f.name} className={cn(['money', 'number', 'percent'].includes(f.type) && 'whitespace-nowrap text-right', struck && 'line-through opacity-50')}>
                              {f.name === 'part_number' && String(it[f.name] ?? '').trim() ? (
                                // Part Number: ikon salin agar cepat ditempel ke sistem lain
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="font-mono">{it[f.name]}</span>
                                  <CopyBtn small text={String(it[f.name]).trim()} label="Part Number" />
                                </span>
                              ) : (
                                <LookupCell f={f} v={it[f.name]} />
                              )}
                            </td>
                          ))}
                          {verifying && (
                            <td className="text-center">
                              {dec === 'del' ? (
                                <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => setDec(it.id, undefined)}>
                                  <Undo2 className="h-3.5 w-3.5" /> Batal
                                </Button>
                              ) : (
                                <Button variant="ghost" className="!px-2 !py-1 text-xs text-red-600" onClick={() => setDec(it.id, 'del')} title="Hapus item dari pengajuan (tidak dihitung ke total)">
                                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                                </Button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 text-right text-sm">
                {verifying ? 'Total setelah verifikasi' : 'Total disetujui'}: <b className="text-base">{formatCurrency(shown[mod.totalField])}</b>
              </div>
            </div>
          )}

          {/* Riwayat */}
          <div>
            <SectionTitle>Riwayat Persetujuan</SectionTitle>
            <HistoryTimeline logs={data.logs} actionLabel={ACTION_LABEL} />
          </div>

          {p.canSetReplacement && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-950/30">
              <label className="label">Nomor Invoice Pengganti</label>
              <div className="flex gap-2">
                <input className="input" value={replacement || doc.no_invoice_pengganti || ''} onChange={(e) => setReplacement(e.target.value.toUpperCase())} />
                <Button loading={busy === 'replacement'} onClick={() => act('replacement', { no_invoice_pengganti: replacement || doc.no_invoice_pengganti })}>Simpan</Button>
              </div>
            </div>
          )}

          {(p.canApprove || p.canRollback) && (
            <div>
              <label className="label">Catatan (wajib untuk tolak/revisi)</label>
              <textarea className="input min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          )}

        </div>
      )}
      <Modal open={waOpen} onClose={() => setWaOpen(false)} title="Kirim WhatsApp Manual" size="sm"
        footer={
          <Button
            onClick={() => {
              const to = wa.to.replace(/\D/g, '').replace(/^0/, '62');
              if (to.length < 10) return toast.error('Pilih atau isi nomor tujuan yang valid');
              window.open(`https://wa.me/${to}?text=${encodeURIComponent(wa.message)}`, '_blank', 'noopener');
              setWaOpen(false);
            }}
          >
            <MessageCircle className="h-4 w-4" /> Kirim via WhatsApp
          </Button>
        }>
        <label className="label">Nomor tujuan</label>
        {!waList ? (
          <div className="mb-3 text-sm text-slate-500">Memuat daftar tujuan...</div>
        ) : (
          <>
            {waList.recipients.length > 0 && (
              <select
                className="input mb-2"
                value={waManual ? '__manual' : wa.to}
                onChange={(e) => {
                  if (e.target.value === '__manual') { setWaManual(true); setWa({ ...wa, to: '' }); }
                  else { setWaManual(false); setWa({ ...wa, to: e.target.value }); }
                }}
              >
                <option value="" disabled>
                  {waList.mode === 'requester' ? '-- Pilih pengaju --' : '-- Pilih Kepala Bengkel / Approver --'}
                </option>
                {Object.entries(
                  waList.recipients.reduce((g: Record<string, any[]>, r: any) => ((g[r.role_label] ||= []).push(r), g), {}),
                ).map(([label, rows]) => (
                  <optgroup key={label} label={waList.mode === 'requester' ? `Pengaju (${label})` : label}>
                    {(rows as any[]).map((r) => (
                      <option key={r.id} value={r.phone} disabled={!r.phone}>
                        {r.name} — {r.phone || 'belum ada No. HP'}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="__manual">Nomor lain (ketik manual)...</option>
              </select>
            )}
            {waList.recipients.length === 0 && (
              <p className="mb-2 text-xs text-amber-600">Tidak ada user tujuan dengan No. HP terdaftar, ketik nomor manual.</p>
            )}
            {waManual && (
              <input className="input mb-3" placeholder="08xxxxxxxxxx" value={wa.to} onChange={(e) => setWa({ ...wa, to: e.target.value })} />
            )}
            {!waManual && <div className="mb-3" />}
          </>
        )}
        <label className="label">Pesan</label>
        <textarea className="input min-h-32" value={wa.message} onChange={(e) => setWa({ ...wa, message: e.target.value })} />
      </Modal>
    </Modal>
  );
}
