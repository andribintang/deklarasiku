import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Copy, FileText, ImageDown, Printer, Receipt, X } from 'lucide-react';
import { toBlob } from 'html-to-image';
import { api } from '../lib/api';
import { cn, formatCurrency, formatDate, formatNumber, statusLabel, terbilang } from '../lib/utils';
import { fileUrls, groupItems, MODULES, ROLE_LABELS, type Field, type ModuleKey } from '../../shared/config';
import { displayValue, useLookup } from '../components/FieldInput';
import { Button, Spinner, useToast } from '../components/ui';

function V({ f, v }: { f: Field; v: any }) {
  const rows = useLookup(f.type === 'lookup' ? f.lookup : undefined);
  return <>{displayValue(f, v, rows)}</>;
}

/** Ukuran kertas yang didukung: minimal A5, maksimal A4. Ukuran dalam mm. */
const PAPERS = {
  A4: { label: 'A4', w: 210, h: 297, pad: 12, font: 11 },
  A5: { label: 'A5', w: 148, h: 210, pad: 8, font: 9 },
  A5L: { label: 'A5 Landscape', w: 210, h: 148, pad: 8, font: 10 },
  A4L: { label: 'A4 Landscape', w: 297, h: 210, pad: 10, font: 11 },
} as const;
type PaperKey = keyof typeof PAPERS;

const isEmpty = (v: any) => v === null || v === undefined || String(v).trim() === '';
const numeric = (f: Field) => ['money', 'number', 'percent'].includes(f.type);

/** Satu kolom tabel cetak; bisa berisi beberapa field yang ditumpuk (baris kedua lebih kecil). */
type PrintCol = { key: string; label: string; fields: Field[]; num: boolean; sum: boolean; total?: (rows: any[]) => string };
const nz = (v: unknown) => Number(v) || 0;
/** Isi baris TOTAL selain kolom subtotal (default: kolom money hasil hitung dijumlahkan). */
const PRINT_TOTALS: Partial<Record<ModuleKey, Record<string, (rows: any[]) => string>>> = {
  // Input Stok Spare Part: TOTAL Qty dan Total Harga Beli (Qty × Harga Beli)
  sparepart_stock: {
    qty: (rows) => formatNumber(rows.reduce((t, it) => t + nz(it.qty), 0)),
    harga_beli: (rows) => formatCurrency(rows.reduce((t, it) => t + nz(it.qty) * nz(it.harga_beli), 0)),
  },
};
/** Kalimat penutup sebelum tanda tangan (kota diambil dari nama cabang). */
const PRINT_CLOSING: Partial<Record<ModuleKey, string>> = {
  sparepart_stock: 'Demikian pengajuan ini kami buat.\nAtas perhatiannya kami ucapkan terima kasih.',
};
/**
 * Susunan kolom item khusus cetak (agar tabel muat di kertas). Field yang tidak disebut tidak dicetak.
 * Pihak Ke-3: Item + No. Akun digabung, No. WO + No. Polisi digabung, Nama Vendor & Catatan tidak dicetak.
 */
/** Kode pendek yang tidak boleh terpotong ke baris baru */
const NOWRAP = new Set(['no_work_order', 'no_polisi', 'no_akun', 'plat_nomor']);
const PRINT_ITEM_COLS: Partial<Record<ModuleKey, string[][]>> = {
  third_party: [['tanggal_transaksi'], ['item_pekerjaan', 'no_akun'], ['no_work_order', 'no_polisi'], ['vendor_id'], ['qty'], ['harga_beli'], ['subtotal_beli'], ['harga_jual'], ['subtotal_jual']],
};

/** Cetak formulir resmi (A5–A4) dan kwitansi Fee Mediator, plus simpan/salin sebagai PNG. */
export default function PrintDoc() {
  const { module, id } = useParams();
  const [sp, setSp] = useSearchParams();
  const toast = useToast();
  const mod = MODULES[module as ModuleKey];
  const [data, setData] = useState<any>(null);
  const [company, setCompany] = useState<any>({});
  const [paperSel, setPaperSel] = useState<PaperKey | ''>('');
  const [busy, setBusy] = useState<'' | 'save' | 'copy'>('');
  const pageRef = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const kind = module === 'mediator' && sp.get('doc') === 'kwitansi' ? 'kwitansi' : 'form';

  useEffect(() => {
    api.get(`/tx/${module}/${id}`).then((r) => setData(r.data));
    api.get('/public/bootstrap').then((r) => setCompany(r.data.company || {}));
  }, [module, id]);

  // Kolom & baris yang akan dicetak (dipakai juga untuk memilih ukuran kertas otomatis)
  const layout = useMemo(() => {
    if (!mod || !data) return null;
    const { doc, items, logs, submitter, steps } = data;
    const shownNames = new Set(mod.headerFields.map((f) => f.name));
    // Item berkelompok (Spare Part per vendor): vendor & Nomor APR dicetak di judul tiap grup, bukan di kepala dokumen
    const groupFields = new Set(mod.itemGroup?.fields || []);
    const headers = mod.headerFields.filter((f) => {
      if (f.name === mod.numberField || f.type === 'file') return false;
      if (groupFields.has(f.name)) return false;
      if (isEmpty(doc[f.name])) return false;
      // Lookup yang namanya sudah tampil lewat field hasil "fill" (mis. mediator_id -> nama_mediator) tidak perlu dicetak dua kali
      if (f.type === 'lookup' && f.fill && Object.entries(f.fill).some(([to, from]) => ['nama', 'name'].includes(from) && shownNames.has(to) && !isEmpty(doc[to]))) return false;
      return true;
    });
    const allItemFields = mod.itemFields || [];
    const colGroups = PRINT_ITEM_COLS[mod.key] || allItemFields.filter((f) => f.name !== 'kategori_id' && !groupFields.has(f.name)).map((f) => [f.name]);
    const itemCols: PrintCol[] = colGroups
      .map((g) => g.map((n) => allItemFields.find((f) => f.name === n)).filter(Boolean) as Field[])
      .filter((fs) => fs.length)
      .map((fs) => ({
        key: fs.map((f) => f.name).join('+'),
        label: fs.map((f) => f.label).join(' / '),
        fields: fs,
        num: fs.length === 1 && numeric(fs[0]),
        // Kolom subtotal (money hasil hitung) dijumlahkan di baris TOTAL
        sum: fs.length === 1 && ((fs[0].type === 'money' && !!fs[0].computed) || !!PRINT_TOTALS[mod.key]?.[fs[0].name]),
        total: fs.length === 1 ? PRINT_TOTALS[mod.key]?.[fs[0].name] : undefined,
      }));
    const okItems = (items || []).filter((it: any) => it.is_approved);
    const itemGroups = groupItems(mod, okItems);
    const lastSubmit = logs.filter((x: any) => x.action === 'SUBMIT' || x.action === 'RESUBMIT').at(-1);
    const signers = [
      // Fee Mediator tidak mencetak kolom pemohon (TTD: Kabeng & ADH, lalu SM, Ops, Finance)
      // Promo Bengkel: diajukan oleh Kepala Bengkel (kolom pemohon tidak dicetak)
      ...(mod.key === 'mediator' || mod.key === 'promo'
        ? []
        : [{ label: 'Diajukan oleh', name: submitter?.display_name, role: (mod.autoSubmitApprove && lastSubmit && ROLE_LABELS[lastSubmit.role as keyof typeof ROLE_LABELS]) || 'Pemohon', sig: submitter?.signature, at: doc.submitted_at }]),
      // Modul tanpa tahap ADH: kolom "Mengetahui ADH" tetap dicetak kosong untuk tanda tangan basah
      // (kecuali modul yang memang tanpa ADH, mis. Cancel Invoice)
      ...(mod.steps.some((s) => s.adhOnly) || mod.noAdhSignature ? [] : [{ label: 'Mengetahui ADH', name: '', role: 'ADH', sig: undefined, at: undefined, note: '' }]),
      // Semua form: kolom "Mengetahui ADH" selalu dicetak (meski approval ADH cabang tidak aktif, diberi keterangan)
      // Tahap pengaju yang tercatat otomatis (autoSubmitApprove) sudah diwakili kolom "Diajukan oleh"
      ...mod.steps.filter((_, i) => !(mod.autoSubmitApprove && i === 0)).map((s: any) => {
        const l = logs.filter((x: any) => x.action === 'APPROVE' && x.status_from === s.status);
        const last = l.at(-1);
        const skipped = !steps.some((x: any) => x.status === s.status);
        return {
          // Fee Mediator: "Diajukan Kepala Bengkel" & "Mengetahui ADH"
          label: s.printLabel ? s.printLabel : s.status === 'WAITING_ADH' ? 'Mengetahui ADH' : mod.key === 'mediator' && s.status === 'WAITING_KABENG' ? 'Diajukan Kepala Bengkel' : `Disetujui ${s.label}`,
          name: l.map((x: any) => x.user_name).join(' & '),
          role: last ? ROLE_LABELS[last.role as keyof typeof ROLE_LABELS] : s.label,
          sig: last?.signature,
          at: last?.created_at,
          note: skipped && !l.length ? (s.adhOnly ? 'Approval ADH tidak aktif di cabang ini' : 'Tidak diperlukan') : '',
        };
      }),
    ];
    // Promo Bengkel: urutan seperti form Excel -> Diajukan Kepala Bengkel, Mengetahui ADH, Disetujui Service Manager
    if (mod.key === 'promo') {
      const ai = signers.findIndex((x: any) => x.label === 'Mengetahui ADH');
      if (ai === 0 && signers.length > 1) signers.splice(1, 0, signers.shift()!);
    }
    // Perkiraan tinggi (mm) di A5 untuk memilih kertas otomatis
    const wide = (f: Field) => f.span === 2 || f.type === 'textarea';
    const headerRows = Math.ceil((headers.filter((f) => !wide(f)).length + 2) / 2) + headers.filter(wide).reduce((s, f) => s + Math.max(1, String(data.doc[f.name]).split('\n').length), 0);
    const estA5 = 28 + headerRows * 4.2 + (itemCols.length ? (okItems.length + 2 + (mod.itemGroup ? itemGroups.length * 2 : 0)) * 5 : 0) + Math.ceil(signers.length / 3) * 27 + 10;
    const auto: PaperKey = mod.key === 'promo' ? 'A4L' : kind === 'kwitansi' ? 'A5L' : itemCols.length <= 6 && estA5 <= PAPERS.A5.h - 2 * PAPERS.A5.pad ? 'A5' : 'A4';
    return { headers, itemCols, okItems, itemGroups, signers, auto, wide };
  }, [mod, data, kind]);

  if (!mod) return <div className="p-6">Modul tidak dikenal</div>;
  if (!data || !layout) return <Spinner />;
  const { doc } = data;
  const paperKey: PaperKey = paperSel || layout.auto;
  const paper = PAPERS[paperKey];
  const number = doc[mod.numberField];
  // Di layar HP halaman diperkecil agar muat tanpa geser ke samping (tidak berpengaruh saat cetak/PNG)
  const zoom = Math.min(1, (vw - 24) / (paper.w * 3.7795));
  const fileName = `${kind === 'kwitansi' ? 'Kwitansi' : mod.shortTitle || mod.title}_${number || id}`.replace(/[^\w.-]+/g, '_');

  const printIt = () => {
    api.post(`/tx/${module}/${id}/print`).catch(() => {});
    window.print();
  };

  const render = () =>
    toBlob(pageRef.current!, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      // Gambar dari domain lain (mis. logo eksternal) yang gagal dimuat diganti piksel kosong agar ekspor tidak gagal
      imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
      style: { boxShadow: 'none', margin: '0' },
    }).then((b) => {
      if (!b) throw new Error('Gagal membuat gambar');
      return b;
    });

  const savePng = async () => {
    setBusy('save');
    try {
      const blob = await render();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileName}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success('Gambar PNG tersimpan');
    } catch (e: any) {
      toast.error(e?.message || 'Gagal menyimpan gambar');
    } finally {
      setBusy('');
    }
  };

  const copyPng = async () => {
    setBusy('copy');
    try {
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('Browser ini belum mendukung salin gambar. Gunakan tombol Simpan PNG.');
      // Blob dikirim sebagai Promise supaya Safari tetap menganggapnya aksi pengguna
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': render() })]);
      toast.success('Gambar tersalin. Tempel (Ctrl+V) di WhatsApp/email.');
    } catch (e: any) {
      toast.error(e?.message || 'Gagal menyalin gambar');
    } finally {
      setBusy('');
    }
  };

  const setKind = (k: 'form' | 'kwitansi') => {
    setPaperSel('');
    setSp(k === 'kwitansi' ? { doc: 'kwitansi' } : {}, { replace: true });
  };

  return (
    <div className="min-h-full bg-slate-200 py-4 print:bg-white print:py-0">
      <style>{`@page { size: ${paper.w}mm ${paper.h}mm; margin: 0; } @media print { .print-zoom { zoom: 1 !important; } .print-page { width: ${paper.w}mm !important; min-height: ${paper.h}mm; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-5xl flex-wrap items-center justify-end gap-2 px-3">
        {module === 'mediator' && (
          <div className="mr-auto inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            <button type="button" onClick={() => setKind('form')} className={cn('flex items-center gap-1 rounded-md px-3 py-1.5', kind === 'form' ? 'bg-brand-600 text-white' : 'text-slate-600')}>
              <FileText className="h-4 w-4" /> Formulir
            </button>
            <button type="button" onClick={() => setKind('kwitansi')} className={cn('flex items-center gap-1 rounded-md px-3 py-1.5', kind === 'kwitansi' ? 'bg-brand-600 text-white' : 'text-slate-600')}>
              <Receipt className="h-4 w-4" /> Kwitansi
            </button>
          </div>
        )}
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          Kertas
          <select className="input h-9 w-auto py-1" value={paperKey} onChange={(e) => setPaperSel(e.target.value as PaperKey)}>
            {(Object.keys(PAPERS) as PaperKey[]).map((k) => (
              <option key={k} value={k}>{PAPERS[k].label}{k === layout.auto ? ' (otomatis)' : ''}</option>
            ))}
          </select>
        </label>
        <Button variant="secondary" onClick={() => window.close()}><X className="h-4 w-4" /> Tutup</Button>
        <Button variant="secondary" loading={busy === 'save'} onClick={savePng}><ImageDown className="h-4 w-4" /> Simpan PNG</Button>
        <Button variant="secondary" loading={busy === 'copy'} onClick={copyPng}><Copy className="h-4 w-4" /> Salin PNG</Button>
        <Button onClick={printIt}><Printer className="h-4 w-4" /> Cetak / PDF</Button>
      </div>
      <div className="print-zoom overflow-x-auto px-3 pb-4 print:overflow-visible print:p-0" style={{ zoom }}>
        <div
          ref={pageRef}
          className="print-page relative mx-auto bg-white text-black shadow-lg"
          style={{ width: `${paper.w}mm`, minHeight: `${paper.h}mm`, padding: `${paper.pad}mm`, fontSize: `${paper.font}px`, lineHeight: 1.35 }}
        >
          {kind === 'kwitansi' ? (
            <Kwitansi data={data} company={company} paper={paperKey} />
          ) : mod.key === 'promo' ? (
            <PromoDoc data={data} company={company} paper={paperKey} signers={layout.signers} />
          ) : (
            <FormDoc mod={mod} data={data} company={company} paper={paperKey} layout={layout} />
          )}
        </div>
      </div>
    </div>
  );
}

function Kop({ company, title, number, sub }: { company: any; title: string; number?: string; sub?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 border-b-2 border-black pb-2">
      <div className="flex min-w-0 items-center gap-2">
        {company.logoUrl && <img src={company.logoUrl} alt="" className="h-10 shrink-0" />}
        <div className="min-w-0">
          <div className="text-[1.3em] font-bold leading-tight">{company.name || 'Bintang Motor'}</div>
          {company.address && <div className="text-[0.9em]">{company.address}</div>}
          {company.phone && <div className="text-[0.9em]">{company.phone}</div>}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[1.25em] font-bold uppercase leading-tight">{title}</div>
        {number && <div className="font-mono">{number}</div>}
        {sub}
      </div>
    </div>
  );
}

function FormDoc({ mod, data, company, paper, layout }: { mod: (typeof MODULES)[ModuleKey]; data: any; company: any; paper: PaperKey; layout: any }) {
  const { doc } = data;
  const { headers, itemCols, okItems, itemGroups, signers, wide } = layout;
  const grp = mod.itemGroup;
  // Fee Mediator: 2 baris (Pemohon, Kabeng, ADH / Service Manager, Manajer Operasional, Manajer Finance)
  const cols = paper === 'A5' || mod.key === 'mediator' ? Math.min(signers.length, 3) : Math.min(signers.length, 6);
  const sigH = paper === 'A4' ? 'h-14' : 'h-10';
  const Row = ({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) => (
    <div className={cn('flex gap-1 py-[1px]', full && 'col-span-2')}>
      <div className={cn('shrink-0 text-slate-700', full ? 'w-[17%]' : 'w-[36%]')}>{label}</div>
      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">: {children}</div>
    </div>
  );
  const short = headers.filter((f: Field) => !wide(f));
  const long = headers.filter((f: Field) => wide(f));
  return (
    <>
      <Kop company={company} title={mod.title} number={doc[mod.numberField]} sub={<div>Status: <b>{statusLabel(doc.status, doc.status_label)}</b></div>} />
      <div className="mb-3 grid grid-cols-2 gap-x-5">
        <Row label="Cabang">{doc.cabang_name}</Row>
        <Row label="Pemohon">{doc.nama_admin}</Row>
        {short.map((f: Field) => (
          <Row key={f.name} label={f.label}><V f={f} v={doc[f.name]} /></Row>
        ))}
        {long.map((f: Field) => (
          <Row key={f.name} label={f.label.replace(/\s*\(.*\)$/, '')} full><V f={f} v={doc[f.name]} /></Row>
        ))}
      </div>
      {itemCols.length > 0 && (() => {
        const firstSum = itemCols.findIndex((c: PrintCol) => c.sum);
        const cell = 'border border-black px-1 py-0.5';
        /** Baris jumlah: kolom subtotal (money hasil hitung) dijumlahkan */
        const sumRow = (label: string, rows: any[], bold: boolean) => (
          <tr className={bold ? '' : 'italic'}>
            <td colSpan={firstSum + 1} className={cn(cell, 'text-right', bold && 'font-bold')}>{label}</td>
            {itemCols.slice(firstSum).map((c: PrintCol) => (
              <td key={c.key} className={cn(cell, 'whitespace-nowrap text-right', bold && 'font-bold')}>
                {c.total ? c.total(rows) : c.sum ? formatCurrency(rows.reduce((t: number, it: any) => t + (Number(it[c.fields[0].name]) || 0), 0)) : ''}
              </td>
            ))}
          </tr>
        );
        return (
          <table className="mb-3 w-full border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className={cell}>No</th>
                {itemCols.map((c: PrintCol) => <th key={c.key} className={cell}>{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {itemGroups.map((g: { key: string; first: any; rows: { it: any }[] }, gi: number) => (
                <Fragment key={g.key}>
                  {grp && (
                    <tr className="bg-slate-50">
                      <td colSpan={itemCols.length + 1} className={cn(cell, 'font-bold')}>
                        {grp.noun} {gi + 1}: {grp.title(g.first)}
                        <span className="ml-3 font-mono">{String(g.first.nomor_apr ?? '').trim() ? `No. APR: ${g.first.nomor_apr}` : 'No. APR: -'}</span>
                      </td>
                    </tr>
                  )}
                  {g.rows.map(({ it }, i: number) => (
                    <tr key={it.id}>
                      <td className={cn(cell, 'text-center')}>{i + 1}</td>
                      {itemCols.map((c: PrintCol) => (
                        <td key={c.key} className={cn(cell, 'break-words', c.num && 'whitespace-nowrap text-right', c.fields.every((f) => f.type === 'date' || NOWRAP.has(f.name)) && 'whitespace-nowrap')}>
                          {c.fields.map((f, j) => (j === 0 ? <V key={f.name} f={f} v={it[f.name]} /> : !isEmpty(it[f.name]) && <div key={f.name} className="text-[0.85em] text-slate-600"><V f={f} v={it[f.name]} /></div>))}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {grp && itemGroups.length > 1 && firstSum >= 0 && sumRow(`Subtotal ${grp.title(g.first)}${String(g.first.nomor_apr ?? '').trim() ? ` (APR ${String(g.first.nomor_apr).trim()})` : ''}`, g.rows.map((r) => r.it), false)}
                </Fragment>
              ))}
              {firstSum >= 0 ? (
                sumRow('TOTAL', okItems, true)
              ) : (
                <tr>
                  <td colSpan={itemCols.length} className={cn(cell, 'text-right font-bold')}>TOTAL</td>
                  <td className={cn(cell, 'whitespace-nowrap text-right font-bold')}>{formatCurrency(doc[mod.totalField])}</td>
                </tr>
              )}
            </tbody>
          </table>
        );
      })()}
      {PRINT_CLOSING[mod.key] && (
        <div className="mt-2 whitespace-pre-line">
          {PRINT_CLOSING[mod.key]}
          <div className="mt-2 font-semibold">
            {String(doc.cabang_name || '').replace(/^(AHASS|CABANG)\s+/i, '')}
            {doc.cabang_name ? ', ' : ''}
            {formatDate(doc[mod.dateField])}
          </div>
        </div>
      )}
      {(mod.key === 'mediator' ? [signers.slice(0, 2), signers.slice(2)] : [signers]).map((row: any[], r: number) => (
        <div
          key={r}
          // Fee Mediator: baris 1 Kepala Bengkel & ADH, baris 2 Service Manager, Manajer Operasional, Manajer Finance (lebar kolom sama, rata tengah)
          className={cn('mt-4 gap-x-3', mod.key === 'mediator' ? 'flex justify-center' : 'grid gap-y-3')}
          style={{ ...(mod.key === 'mediator' ? {} : { gridTemplateColumns: `repeat(${cols}, 1fr)` }), breakInside: 'avoid' }}
        >
          {row.map((s: any, i: number) => (
            <div key={i} className="text-center" style={{ breakInside: 'avoid', ...(mod.key === 'mediator' ? { width: 'calc((100% - 1.5rem) / 3)' } : {}) }}>
              <div className="mb-0.5 text-[0.9em]">{s.label}</div>
              <div className={cn('flex items-center justify-center', sigH)}>{s.sig ? <img src={s.sig} alt="ttd" className="max-h-full" /> : s.name ? <span className="text-[0.8em] italic text-slate-500">(tanda tangan elektronik)</span> : s.note ? <span className="text-[0.75em] italic text-slate-400">{s.note}</span> : null}</div>
              <div className="border-t border-black pt-0.5 font-bold">{s.name || (s.note ? '-' : '...................')}</div>
              <div className="text-[0.8em]">{s.role}</div>
              <div className="text-[0.8em]">{s.at ? formatDate(s.at, true) : ''}</div>
            </div>
          ))}
        </div>
      ))}
      <div className="mt-4 text-[0.8em] text-slate-500">Dicetak dari System Approval Bintang Motor pada {new Date().toLocaleString('id-ID')}</div>
    </>
  );
}

/** Formulir Pengajuan Promo Bengkel: mengikuti form Excel (data promo kiri, materi desain kanan, tabel part, S&K, tanda tangan). */
function PromoDoc({ data, company, paper, signers }: { data: any; company: any; paper: PaperKey; signers: any[] }) {
  const { doc, items } = data;
  const ok = (items || []).filter((it: any) => it.is_approved);
  const imgs = fileUrls(doc.materi_desain_url);
  const metode = [String(doc.metode_sosialisasi || '').replace(/(^|,\s*)Lainnya(?=,|$)/, '').replace(/^,\s*|,\s*$/g, ''), doc.metode_lainnya].filter((x) => String(x || '').trim()).join(', ');
  const cell = 'border border-black px-1.5 py-[3px] align-top';
  const lab = cn(cell, 'w-[34%] bg-slate-50 font-bold');
  const portrait = paper === 'A4' || paper === 'A5';
  const range = (a: string, b: string) => (
    <>
      <td className={cn(cell, 'text-center')}>{formatDate(a)}</td>
      <td className={cn(cell, 'w-[8%] text-center')}>s/d</td>
      <td className={cn(cell, 'text-center')}>{formatDate(b)}</td>
    </>
  );
  const Info = (
    <table className="w-full border-collapse">
      <tbody>
        <tr><td className={lab}>Cabang</td><td colSpan={3} className={cell}>{doc.cabang_name}</td></tr>
        <tr><td className={lab}>Kepala Bengkel</td><td colSpan={3} className={cell}>{signers[0]?.name || doc.kepala_bengkel || '-'}</td></tr>
        <tr><td className={lab}>Nama Promo</td><td colSpan={3} className={cell}>{doc.nama_promo}</td></tr>
        <tr><td className={lab}>Target Konsumen</td><td colSpan={3} className={cell}>{doc.target_konsumen}</td></tr>
        <tr><td className={lab}>Metode Sosialisasi</td><td colSpan={3} className={cell}>{metode || '-'}</td></tr>
        <tr><td className={lab}>Periode Sosialisasi</td>{range(doc.sosialisasi_mulai, doc.sosialisasi_selesai)}</tr>
        <tr><td className={lab}>Biaya Promosi / Unit</td><td colSpan={3} className={cn(cell, 'text-right')}>{formatCurrency(doc.biaya_per_unit)}</td></tr>
        <tr><td className={lab}>Target UE dari Promosi</td><td colSpan={3} className={cn(cell, 'text-right')}>{formatNumber(doc.target_ue)} unit</td></tr>
        <tr><td className={lab}>Total Estimasi Biaya Promosi</td><td colSpan={3} className={cn(cell, 'bg-yellow-200 text-right text-[1.15em] font-bold')}>{formatCurrency(doc.total_estimasi_biaya)}</td></tr>
        <tr><td className={lab}>Masa Berlaku Promo</td>{range(doc.berlaku_mulai, doc.berlaku_selesai)}</tr>
      </tbody>
    </table>
  );
  const Design = (
    <div className="flex h-full flex-col border border-black">
      <div className="border-b border-black bg-slate-100 py-[3px] text-center font-bold">MATERI DESAIN PROMO</div>
      <div className={cn('flex flex-1 items-center justify-center gap-2 p-2', portrait ? 'min-h-[60mm]' : 'min-h-[45mm]')}>
        {imgs.length ? (
          imgs.map((u, i) => <img key={u} src={u} alt={`Materi desain ${i + 1}`} className={cn('min-w-0 object-contain', imgs.length > 1 ? 'max-w-[49%]' : 'max-w-full', portrait ? 'max-h-[75mm]' : 'max-h-[62mm]')} />)
        ) : (
          <span className="text-[0.85em] italic text-slate-400">Belum ada materi desain</span>
        )}
      </div>
    </div>
  );
  return (
    <>
      <Kop company={company} title="Form Pengajuan Promo Bengkel" number={doc.no_pengajuan} sub={<><div>Tanggal: {formatDate(doc.tanggal)}</div><div>Status: <b>{statusLabel(doc.status, doc.status_label)}</b></div></>} />
      <div className={cn('mb-2.5 grid gap-3', portrait ? 'grid-cols-1' : 'grid-cols-[1.55fr_1fr]')}>
        {Info}
        {Design}
      </div>
      <table className="mb-2.5 w-full border-collapse">
        <thead>
          <tr className="bg-slate-100">
            {['No', 'Part Number', 'Item Name', 'HET', 'Diskon', 'Potongan / Unit', 'Harga Promo'].map((h) => <th key={h} className={cn(cell, 'text-center')}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {ok.map((it: any, i: number) => (
            <tr key={it.id}>
              <td className={cn(cell, 'w-[5%] text-center')}>{i + 1}</td>
              <td className={cn(cell, 'whitespace-nowrap font-mono')}>{it.part_number}</td>
              <td className={cn(cell, 'break-words')}>{it.item_name}</td>
              <td className={cn(cell, 'whitespace-nowrap text-right')}>{formatCurrency(it.het)}</td>
              <td className={cn(cell, 'whitespace-nowrap text-center')}>{formatNumber(it.diskon_persen)}%</td>
              <td className={cn(cell, 'whitespace-nowrap text-right')}>{formatCurrency(it.potongan)}</td>
              <td className={cn(cell, 'whitespace-nowrap text-right')}>{formatCurrency(it.harga_promo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border border-black px-2 py-1">
        <div className="font-bold">Syarat dan Ketentuan</div>
        <div className="whitespace-pre-wrap break-words">{doc.syarat_ketentuan || '-'}</div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-x-6" style={{ breakInside: 'avoid' }}>
        {signers.map((s: any, i: number) => (
          <div key={i} className="text-center">
            <div className="mb-0.5 text-[0.9em]">{s.label}</div>
            <div className="flex h-14 items-center justify-center">{s.sig ? <img src={s.sig} alt="ttd" className="max-h-full" /> : s.name ? <span className="text-[0.8em] italic text-slate-500">(tanda tangan elektronik)</span> : s.note ? <span className="text-[0.75em] italic text-slate-400">{s.note}</span> : null}</div>
            <div className="border-t border-black pt-0.5 font-bold">{s.name || (s.note ? '-' : '...................')}</div>
            <div className="text-[0.8em]">{s.role}</div>
            <div className="text-[0.8em]">{s.at ? formatDate(s.at, true) : ''}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 text-[0.8em] text-slate-500">Dicetak dari System Approval Bintang Motor pada {new Date().toLocaleString('id-ID')}</div>
    </>
  );
}

/** Kwitansi tanda terima Fee Mediator, diserahkan kepada mediator. */
function Kwitansi({ data, company, paper }: { data: any; company: any; paper: PaperKey }) {
  const { doc, items } = data;
  const mod = MODULES.mediator;
  const kategori = mod.headerFields.find((f) => f.name === 'kategori_insentif_id')!;
  const ok = (items || []).filter((it: any) => it.is_approved);
  const total = Number(doc.grand_total) || 0;
  const plats = ok.map((it: any) => it.plat_nomor).filter(Boolean);
  const platText = plats.length > 12 ? `${plats.slice(0, 12).join(', ')} dan ${plats.length - 12} unit lainnya` : plats.join(', ');
  const final = doc.status === 'FINISH';
  const tgl = formatDate(final ? doc.finished_at || doc.updated_at : new Date().toISOString());
  const kota = String(doc.cabang_name || '').replace(/^(AHASS|CABANG)\s+/i, '');
  const meterai = total >= 5_000_000;
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex gap-2 border-b border-dotted border-slate-400 py-1.5">
      <div className="w-[24%] shrink-0 font-semibold">{label}</div>
      <div className="min-w-0 flex-1">: {children}</div>
    </div>
  );
  return (
    <>
      {!final && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <div className="-rotate-[20deg] whitespace-nowrap text-[5em] font-black uppercase tracking-widest text-red-600/10">Belum Final</div>
        </div>
      )}
      <Kop company={company} title="Kwitansi" number={doc.no_pengajuan} sub={<div className="text-[0.9em]">Fee Mediator</div>} />
      <div className={cn('mt-4', paper === 'A5' ? 'text-[1.1em]' : 'text-[1.3em]')}>
        <Row label="Sudah terima dari">{company.name || 'Bintang Motor'}{doc.cabang_name ? ` – ${doc.cabang_name}` : ''}</Row>
        <Row label="Uang sejumlah">
          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-semibold italic capitalize"># {terbilang(total)} rupiah #</span>
        </Row>
        <Row label="Untuk pembayaran">
          Fee mediator{doc.kategori_insentif_id ? <> (<V f={kategori} v={doc.kategori_insentif_id} />)</> : ''} atas referensi <b>{ok.length} unit</b> kendaraan
          {Number(doc.fee_perunit) ? ` @ ${formatCurrency(doc.fee_perunit)}` : ''}
          {doc.lokasi_event ? `, sumber ${doc.lokasi_event}` : ''}
          {platText && <div className="mt-0.5 text-[0.85em] text-slate-700">No. Polisi: {platText}</div>}
        </Row>
        <Row label="Dibayar melalui">
          {doc.payment_method === 'CASH' ? 'Tunai' : <>Transfer {doc.bank_name} {doc.bank_account_no}{doc.bank_account_name ? ` a/n ${doc.bank_account_name}` : ''}</>}
        </Row>
      </div>
      <div className={cn('mt-6 flex items-end justify-between gap-6 text-[1.15em]', paper === 'A5' && 'flex-col items-stretch')}>
        <div className="shrink-0">
          <div className="inline-block -skew-x-6 border-2 border-black bg-slate-100 px-4 py-2 text-[1.6em] font-bold">{formatCurrency(total)}</div>
          <div className="mt-1 text-[0.8em] text-slate-600">Status pengajuan: <b>{statusLabel(doc.status, doc.status_label)}</b></div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-4 text-center">
          <div>
            <div>&nbsp;</div>
            <div>Yang Menyerahkan,</div>
            <div className="h-20" />
            <div className="border-t border-black pt-0.5">&nbsp;</div>
            <div className="text-[0.85em]">Kasir / Admin Cabang</div>
          </div>
          <div>
            <div>{kota ? `${kota}, ` : ''}{tgl}</div>
            <div>Penerima,</div>
            <div className="flex h-20 items-center justify-start">
              {meterai && <div className="ml-1 flex h-12 w-10 items-center justify-center border border-dashed border-slate-400 text-[0.7em] leading-tight text-slate-400">Meterai<br />10.000</div>}
            </div>
            <div className="border-t border-black pt-0.5 font-bold uppercase">{doc.nama_mediator || '................................'}</div>
            <div className="text-[0.85em]">Mediator</div>
          </div>
        </div>
      </div>
      <div className="mt-5 text-[0.75em] text-slate-500">Dicetak dari System Approval Bintang Motor pada {new Date().toLocaleString('id-ID')}. Kwitansi sah bila ditandatangani penerima.</div>
    </>
  );
}
