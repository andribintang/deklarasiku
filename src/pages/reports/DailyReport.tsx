import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate, periodRange, PERIODS, statusLabel } from '../../lib/utils';
import { exportExcel } from '../../lib/excel';
import { Filters, filterParams } from '../ModulePage';
import { useCabangList } from '../../components/DocForm';
import { Button, Empty, Modal, PageHeader, Spinner } from '../../components/ui';
import { STATUS_LABELS } from '../../../shared/config';

const COLS = [
  { key: 'tanggal', label: 'Tanggal' }, { key: 'jenis', label: 'Jenis' }, { key: 'cabang_name', label: 'Cabang' }, { key: 'no_pengajuan', label: 'No. Pengajuan' },
  { key: 'item', label: 'Item' }, { key: 'nama_kategori', label: 'Kategori' }, { key: 'no_akun', label: 'No. Akun' }, { key: 'nama_vendor', label: 'Vendor' },
  { key: 'qty', label: 'Qty' }, { key: 'harga', label: 'Harga' }, { key: 'total', label: 'Total' }, { key: 'catatan', label: 'Catatan' },
  { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status, r.status_label) },
];

export default function DailyReport() {
  const cabang = useCabangList();
  const [f, setF] = useState<Record<string, string>>({ period: 'THIS_MONTH', status: 'ALL', cabang_id: 'ALL' });
  const [rows, setRows] = useState<any[] | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [exp, setExp] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    setRows(null);
    api.get('/reports/daily', { params: filterParams(f) }).then((r) => setRows(r.data));
  }, [f]);
  const days = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const r of rows || []) {
      const k = String(r.tanggal).slice(0, 10);
      m.set(k, [...(m.get(k) || []), r]);
    }
    return [...m.entries()];
  }, [rows]);

  const doExport = async () => {
    const p = exp!.period === 'CUSTOM' ? { from: exp!.from, to: exp!.to } : periodRange(exp!.period);
    const r = await api.get('/reports/daily', { params: { ...p, cabang_id: exp!.cabang_id, status: exp!.status } });
    const good = r.data.filter((x: any) => x.is_approved);
    exportExcel(`Laporan_Harian_${p.from || 'semua'}_${p.to || ''}`, [
      { name: 'Detail', columns: COLS, rows: good },
      { name: 'Rekap Harian', columns: [{ key: 'tanggal', label: 'Tanggal' }, { key: 'n', label: 'Jumlah Item' }, { key: 'total', label: 'Total' }],
        rows: Object.values(good.reduce((a: any, x: any) => { const k = String(x.tanggal).slice(0, 10); a[k] ||= { tanggal: k, n: 0, total: 0 }; a[k].n++; a[k].total += Number(x.total); return a; }, {})) },
    ]);
    setExp(null);
  };

  return (
    <div>
      <PageHeader title="Laporan Harian Pengeluaran" subtitle="Gabungan Deklarasi Bengkel & Jasa Pihak Ke-3"
        actions={<Button variant="secondary" onClick={() => setExp({ period: f.period, from: f.from || '', to: f.to || '', cabang_id: f.cabang_id, status: f.status })}><Download className="h-4 w-4" /> Export Excel</Button>} />
      <Filters value={f} onChange={setF} />
      <div className="card max-h-[70vh] overflow-auto">
        {!rows ? <Spinner /> : !days.length ? <Empty /> : (
          <table className="tbl">
            <thead><tr><th /><th>Tanggal</th><th>Jumlah Item</th><th className="text-right">Bengkel</th><th className="text-right">Pihak Ke-3</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {days.map(([d, list]) => {
                const ok = list.filter((x) => x.is_approved);
                const sum = (j?: string) => ok.filter((x) => !j || x.jenis === j).reduce((s, x) => s + Number(x.total), 0);
                return (
                  <Fragment key={d}>
                    <tr className="cursor-pointer font-medium" onClick={() => setOpen({ ...open, [d]: !open[d] })}>
                      <td>{open[d] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                      <td>{formatDate(d)}</td><td>{list.length}</td>
                      <td className="text-right">{formatCurrency(sum('BENGKEL'))}</td><td className="text-right">{formatCurrency(sum('PIHAK KE-3'))}</td><td className="text-right font-bold">{formatCurrency(sum())}</td>
                    </tr>
                    {open[d] && list.map((x, i) => (
                      <tr key={d + i} className={`bg-slate-50 text-xs dark:bg-slate-800/30 ${x.is_approved ? '' : 'line-through opacity-50'}`}>
                        <td /><td>{x.jenis}</td><td>{x.no_pengajuan} • {x.cabang_name}</td><td colSpan={2}>{x.item} {x.nama_vendor ? `(${x.nama_vendor})` : ''} — {x.nama_kategori} {x.catatan ? `• ${x.catatan}` : ''}</td><td className="text-right">{formatCurrency(x.total)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              {(() => {
                const ok = days.flatMap(([, l]) => l).filter((x) => x.is_approved);
                const sum = (j?: string) => ok.filter((x) => !j || x.jenis === j).reduce((s, x) => s + Number(x.total), 0);
                return (
                  <tr>
                    <td /><td>Total ({days.length} hari)</td><td>{days.reduce((n, [, l]) => n + l.length, 0)}</td>
                    <td className="whitespace-nowrap text-right">{formatCurrency(sum('BENGKEL'))}</td><td className="whitespace-nowrap text-right">{formatCurrency(sum('PIHAK KE-3'))}</td><td className="whitespace-nowrap text-right">{formatCurrency(sum())}</td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
        )}
      </div>
      <Modal open={!!exp} onClose={() => setExp(null)} title="Parameter Export Excel" size="sm" footer={<Button onClick={doExport}>Export</Button>}>
        {exp && (
          <div className="space-y-3">
            <div><label className="label">Periode</label>
              <select className="input" value={exp.period} onChange={(e) => setExp({ ...exp, period: e.target.value })}>{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {exp.period === 'CUSTOM' && <div className="grid grid-cols-2 gap-2"><input type="date" className="input" value={exp.from} onChange={(e) => setExp({ ...exp, from: e.target.value })} /><input type="date" className="input" value={exp.to} onChange={(e) => setExp({ ...exp, to: e.target.value })} /></div>}
            <div><label className="label">Cabang</label>
              <select className="input" value={exp.cabang_id} onChange={(e) => setExp({ ...exp, cabang_id: e.target.value })}><option value="ALL">Semua Cabang</option>{cabang.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="label">Status</label>
              <select className="input" value={exp.status} onChange={(e) => setExp({ ...exp, status: e.target.value })}><option value="ALL">Semua</option><option value="WAITING">Dalam Proses</option>{Object.entries(STATUS_LABELS).filter(([k]) => k !== 'DRAFT').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
