import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate, formatNumber, statusLabel } from '../../lib/utils';
import { exportExcel } from '../../lib/excel';
import { Filters, filterParams } from '../ModulePage';
import { Button, PageHeader, StatusBadge } from '../../components/ui';
import DataTable from '../../components/DataTable';
import { useLookup } from '../../components/FieldInput';
import { countsInTotal } from '../../../shared/reports';
import { totalText } from './totals';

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
  const counted = (r: any) => !!r.is_approved && countsInTotal(r, f.status);
  const cols = [
    { key: 'doc_date', label: 'Tgl Deklarasi' }, { key: 'doc_number', label: 'No. Pengajuan' }, { key: 'cabang_name', label: 'Cabang' },
    { key: 'tanggal_transaksi', label: 'Tgl Transaksi' }, { key: 'item_keterangan', label: 'Item' }, { key: 'nama_kategori', label: 'Kategori' },
    { key: 'no_akun', label: 'No. Akun' }, { key: 'qty', label: 'Qty' }, { key: 'harga', label: 'Harga' }, { key: 'subtotal', label: 'Subtotal' },
    { key: 'catatan', label: 'Catatan' }, { key: 'status', label: 'Status', get: (r: any) => statusLabel(r.status, r.status_label) },
    { key: 'is_approved', label: 'Item Disetujui', get: (r: any) => (r.is_approved ? 'Ya' : 'Tidak') },
  ];
  return (
    <div>
      <PageHeader title="Laporan Detail Item Bengkel" subtitle={rows ? `${rows.length} item • ${totalText(rows.filter((r) => r.is_approved), 'subtotal', f.status)}` : ''}
        actions={<Button variant="secondary" onClick={() => exportExcel('Detail_Item_Bengkel', [{ name: 'Detail Item', columns: cols, rows: rows || [] }])}><Download className="h-4 w-4" /> Excel Lengkap</Button>} />
      <Filters value={f} onChange={setF} extra={
        <select className="input" value={kat} onChange={(e) => setKat(e.target.value)}>
          <option value="">Semua Kategori</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.nama_kategori}</option>)}
        </select>} />
      <DataTable
        id="report_items"
        rows={rows}
        rowKey={(r) => r.id}
        exportName="Detail_Item_Bengkel"
        totalFilter={counted}
        totalLabel={f.status === 'ALL' ? 'Total Selesai' : 'Total'}
        rowClassName={(r) => (r.is_approved && r.status !== 'REJECTED' ? undefined : 'opacity-50 [&_td]:line-through')}
        columns={[
          { key: 'doc_date', header: 'Tgl Deklarasi', render: (r) => <span className="whitespace-nowrap">{formatDate(r.doc_date)}</span> },
          { key: 'doc_number', header: 'No. Pengajuan', className: 'whitespace-nowrap font-medium text-brand-700' },
          { key: 'cabang_name', header: 'Cabang', className: 'whitespace-nowrap' },
          { key: 'tanggal_transaksi', header: 'Tgl Transaksi', render: (r) => <span className="whitespace-nowrap">{formatDate(r.tanggal_transaksi)}</span> },
          { key: 'item_keterangan', header: 'Item', minWidth: 180 },
          { key: 'nama_kategori', header: 'Kategori' },
          { key: 'no_akun', header: 'No. Akun', className: 'whitespace-nowrap' },
          { key: 'qty', header: 'Qty', align: 'right', total: true, render: (r) => formatNumber(r.qty) },
          { key: 'harga', header: 'Harga', align: 'right', render: (r) => formatCurrency(r.harga) },
          { key: 'subtotal', header: 'Subtotal', align: 'right', total: 'money', render: (r) => formatCurrency(r.subtotal) },
          { key: 'catatan', header: 'Catatan', hidden: true },
          { key: 'is_approved', header: 'Item Disetujui', hidden: true, value: (r) => (r.is_approved ? 'Ya' : 'Tidak') },
          { key: 'status', header: 'Status', value: (r) => statusLabel(r.status, r.status_label), render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
        ]}
      />
    </div>
  );
}
