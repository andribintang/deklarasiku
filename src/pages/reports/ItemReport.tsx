import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate, formatNumber, statusLabel } from '../../lib/utils';
import { exportExcel } from '../../lib/excel';
import { Filters, filterParams } from '../ModulePage';
import { Button, Empty, PageHeader, Spinner, StatusBadge } from '../../components/ui';
import { useLookup } from '../../components/FieldInput';

export default function ItemReport() {
  const [f, setF] = useState<Record<string, string>>({ period: 'THIS_MONTH', status: 'ALL', cabang_id: 'ALL' });
  const [kat, setKat] = useState('');
  const cats = useLookup('expense_categories_bengkel');
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => {
    setRows(null);
    const t = setTimeout(() => api.get('/reports/items/workshop', { params: { ...filterParams(f), kategori_id: kat || undefined } }).then((r) => setRows(r.data)), 300);
    return () => clearTimeout(t);
  }, [f, kat]);
  const total = (rows || []).filter((r) => r.is_approved).reduce((s, r) => s + Number(r.subtotal), 0);
  const cols = [
    { key: 'doc_date', label: 'Tgl Deklarasi' }, { key: 'doc_number', label: 'No. Pengajuan' }, { key: 'cabang_name', label: 'Cabang' },
    { key: 'tanggal_transaksi', label: 'Tgl Transaksi' }, { key: 'item_keterangan', label: 'Item' }, { key: 'nama_kategori', label: 'Kategori' },
    { key: 'no_akun', label: 'No. Akun' }, { key: 'qty', label: 'Qty' }, { key: 'harga', label: 'Harga' }, { key: 'subtotal', label: 'Subtotal' },
    { key: 'catatan', label: 'Catatan' }, { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status) },
    { key: 'is_approved', label: 'Item Disetujui', get: (r: any) => (r.is_approved ? 'Ya' : 'Tidak') },
  ];
  return (
    <div>
      <PageHeader title="Laporan Detail Item Bengkel" subtitle={rows ? `${rows.length} item • Total disetujui ${formatCurrency(total)}` : ''}
        actions={<Button variant="secondary" onClick={() => exportExcel('Detail_Item_Bengkel', [{ name: 'Detail Item', columns: cols, rows: rows || [] }])}><Download className="h-4 w-4" /> Excel</Button>} />
      <Filters value={f} onChange={setF} extra={
        <select className="input" value={kat} onChange={(e) => setKat(e.target.value)}>
          <option value="">Semua Kategori</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.nama_kategori}</option>)}
        </select>} />
      <div className="card overflow-x-auto">
        {!rows ? <Spinner /> : !rows.length ? <Empty /> : (
          <table className="tbl">
            <thead><tr>{cols.slice(0, 12).map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={r.is_approved ? '' : 'opacity-50 line-through'}>
                <td className="whitespace-nowrap">{formatDate(r.doc_date)}</td><td className="whitespace-nowrap">{r.doc_number}</td><td>{r.cabang_name}</td>
                <td className="whitespace-nowrap">{formatDate(r.tanggal_transaksi)}</td><td>{r.item_keterangan}</td><td>{r.nama_kategori}</td><td>{r.no_akun}</td>
                <td className="text-right">{formatNumber(r.qty)}</td><td className="whitespace-nowrap text-right">{formatCurrency(r.harga)}</td><td className="whitespace-nowrap text-right">{formatCurrency(r.subtotal)}</td>
                <td>{r.catatan}</td><td><StatusBadge status={r.status} /></td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
