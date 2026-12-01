import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Circle, Clock, Copy, MessageCircle, Pencil, Printer, Receipt, RotateCcw, Send, Trash2, Undo2, X } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatCurrency, formatDate } from '../lib/utils';
import { fileUrls, PARALLEL_STATUS, ROLE_LABELS, ROLLBACK_MAX_DAYS, stepDone, type ModuleDef } from '../../shared/config';
import { displayValue, useLookup } from './FieldInput';
import { Button, confetti, Modal, Spinner, StatusBadge, useToast } from './ui';
import { refreshBadges } from './Shell';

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
};

/** Salin teks ke clipboard (fallback untuk browser lama / non-HTTPS). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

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
  const approvedLog = (status: string) => data?.logs.filter((l: any) => l.action === 'APPROVE' && l.status_from === status);
  const curIdx = data ? data.steps.findIndex((s: any) => s.status === doc.status) : -1;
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
                ? 'Belum ditandatangani Kepala Bengkel: ubah lalu kirim ulang'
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
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={doc.status} />
            <span className="text-sm text-slate-500">
              {doc.cabang_name} • oleh {doc.nama_admin} • {formatDate(doc.created_at, true)}
            </span>
            {doc.print_status === 'PRINTED' && <span className="text-xs text-slate-400">Dicetak {doc.printed_by} {formatDate(doc.printed_at, true)}</span>}
          </div>
          {doc.rejection_reason && doc.status === 'REJECTED' && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700"><b>Alasan ditolak:</b> {doc.rejection_reason}</div>
          )}
          {doc.revision_notes && doc.status === 'DRAFT' && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><b>Catatan revisi:</b> {doc.revision_notes}</div>
          )}

          {/* Timeline approval */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
            <span className="flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Pengajuan</span>
            {data.steps.map((s: any, i: number) => {
              // Setelah Kepala Bengkel (tahap pertama), semua tahap berjalan paralel
              const done =
                doc.status === 'FINISH' || (isParallel ? i === 0 || stepDone(s, approvals) : curIdx > -1 && i < curIdx);
              const active = isParallel ? i > 0 && !done : i === curIdx;
              const log = approvedLog(s.status)?.at(-1);
              const roleDone = s.parallel && !done ? approvals.filter((a) => a.startsWith(s.status + ':')).map((a) => ROLE_LABELS[a.split(':')[1] as keyof typeof ROLE_LABELS] || a.split(':')[1]) : [];
              return (
                <span key={s.status} className="flex items-center gap-1">
                  <span className="text-slate-300">{i > 1 ? '|' : '→'}</span>
                  {i === 1 && <span className="rounded bg-sky-100 px-1 text-[10px] font-semibold uppercase text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">paralel</span>}
                  <span className={cn('flex items-center gap-1', done ? 'font-semibold text-emerald-700' : active ? 'font-semibold text-amber-600' : 'text-slate-400')}>
                    {done ? <CheckCircle2 className="h-4 w-4" /> : active ? <Clock className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                    {s.label}
                    {roleDone.length > 0 && <span>({roleDone.join(', ')} ✓)</span>}
                    {done && log && <span className="font-normal text-slate-500">({log.user_name})</span>}
                  </span>
                </span>
              );
            })}
            {data.steps.length > 1 && (
              <span className="flex items-center gap-1">
                <span className="text-slate-300">→</span>
                <span className={cn('flex items-center gap-1', doc.status === 'FINISH' ? 'font-semibold text-emerald-700' : 'text-slate-400')}>
                  {doc.status === 'FINISH' ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />} Selesai
                </span>
              </span>
            )}
          </div>

          {mod.key === 'cancel_invoice' && (
            <InvoiceHighlight
              numbers={[doc.no_invoice, doc.no_invoice_2].map((x) => String(x ?? '').trim()).filter(Boolean)}
            />
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
            {mod.headerFields
              .filter((f) => !(f.legacy && (doc[f.name] === null || doc[f.name] === undefined || doc[f.name] === '')))
              .filter((f) => !(mod.key === 'cancel_invoice' && (f.name === 'no_invoice' || f.name === 'no_invoice_2')))
              .map((f) => (
              <div key={f.name} className={f.span === 2 ? 'col-span-2' : ''}>
                <div className="label">{f.label}</div>
                <div className="whitespace-pre-wrap text-sm font-medium">
                  {f.type === 'file' ? (
                    fileUrls(doc[f.name]).length ? (
                      <span className="flex flex-wrap gap-x-3">
                        {fileUrls(doc[f.name]).map((u, i, all) => (
                          <a key={u} href={u} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                            {all.length > 1 ? `Lihat file ${i + 1}` : 'Lihat file'}
                          </a>
                        ))}
                      </span>
                    ) : (
                      '-'
                    )
                  ) : (
                    <LookupCell f={f} v={shown[f.name]} />
                  )}
                </div>
              </div>
            ))}
          </div>

          {mod.itemFields && (
            <div>
              <h4 className="mb-2 font-semibold">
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
                      {mod.itemFields.map((f) => <th key={f.name}>{f.label}</th>)}
                      {verifying && <th className="text-center">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it: any, idx: number) => {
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
                          {mod.itemFields!.map((f) => (
                            <td key={f.name} className={cn(['money', 'number', 'percent'].includes(f.type) && 'whitespace-nowrap text-right', struck && 'line-through opacity-50')}>
                              <LookupCell f={f} v={it[f.name]} />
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
            <h4 className="mb-2 font-semibold">Riwayat Persetujuan</h4>
            <ol className="space-y-2 border-l-2 border-slate-200 pl-4 dark:border-slate-700">
              {data.logs.map((l: any) => (
                <li key={l.id} className="text-sm">
                  <b>{l.user_name}</b> <span className="text-slate-500">({ROLE_LABELS[l.role as keyof typeof ROLE_LABELS] || l.role})</span> — {ACTION_LABEL[l.action] || l.action}
                  {l.status_to && l.status_from !== l.status_to && <> → <StatusBadge status={l.status_to} /></>}
                  <span className="ml-2 text-xs text-slate-400">{formatDate(l.created_at, true)}</span>
                  {l.notes && <div className="whitespace-pre-line text-xs italic text-slate-500">“{l.notes}”</div>}
                </li>
              ))}
            </ol>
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
