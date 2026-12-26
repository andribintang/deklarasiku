import { useEffect, useMemo, useState } from 'react';
import { api, errMsg } from '../../lib/api';
import { MODULES, SUMBER_STOK } from '../../../shared/config';
import { buildReport, cancelReasons, KONDISI_PROMO, previousRange, sparepartVendors, thirdPartyVendors, workshopCategories, type ReportData, type ReportModule } from '../../../shared/reports';
import { filterParams } from '../ModulePage';
import { useToast } from '../../components/ui';
import ReportView, { DEFAULT_FILTER } from './ReportView';

const TITLES: Record<ReportModule, string> = {
  workshop: 'Rekap Pengeluaran Bengkel',
  third_party: 'Rekap Jasa Pihak Ke-3',
  sparepart: 'Laporan Pembelian Spare Part',
  mediator: 'Laporan Fee Mediator',
  service_activity: 'Laporan Kegiatan Servis',
  cancel_invoice: 'Rekap Cancel Invoice',
  sparepart_stock: 'Laporan Input Stok Spare Part',
  promo: 'Laporan Promo Bengkel',
};
/** Label pilihan "semua" untuk filter khas tiap modul */
const EXTRA_ALL: Record<ReportModule, string> = {
  workshop: 'Semua Kategori',
  third_party: 'Semua Vendor',
  sparepart: 'Semua Vendor',
  mediator: 'Semua Pembayaran',
  service_activity: 'Semua Kategori Kegiatan',
  cancel_invoice: 'Semua Alasan',
  sparepart_stock: 'Semua Sumber Barang',
  promo: 'Semua Kondisi',
};
type Basis = 'document' | 'finished' | 'active' | 'paid';
/** Pilihan dasar tanggal untuk periode (pilihan pertama = default). Modul lain memakai tanggal pengajuan. */
const BASIS: Partial<Record<ReportModule, { value: Basis; label: string }[]>> = {
  // Invoice lama bisa dibatalkan bulan ini
  cancel_invoice: [{ value: 'document', label: 'Tanggal Invoice' }, { value: 'finished', label: 'Tanggal Selesai' }],
  // Untuk dicocokkan dengan buku kas/bank
  mediator: [{ value: 'document', label: 'Tanggal Pengajuan' }, { value: 'paid', label: 'Tanggal Bayar' }],
  // Promo yang diajukan bulan lalu bisa masih berjalan bulan ini
  promo: [{ value: 'active', label: 'Masa Berlaku' }, { value: 'document', label: 'Tanggal Pengajuan' }],
};
/** Pilihan filter khas yang diambil dari data periode terpilih */
const EXTRA_OPTIONS: Partial<Record<ReportModule, (d: ReportData) => string[]>> = {
  workshop: workshopCategories,
  third_party: thirdPartyVendors,
  sparepart: sparepartVendors,
  cancel_invoice: cancelReasons,
};

export default function ModuleReport({ module }: { module: ReportModule }) {
  const mod = MODULES[module];
  const toast = useToast();
  const [f, setF] = useState(DEFAULT_FILTER);
  const [extra, setExtra] = useState('');
  const basisOptions = BASIS[module];
  const [basis, setBasis] = useState<Basis>(basisOptions?.[0].value || 'document');
  const [data, setData] = useState<{ cur: ReportData; prev: ReportData | null } | null>(null);

  useEffect(() => {
    let alive = true;
    const { from, to, cabang_id } = filterParams(f);
    const before = previousRange(from, to);
    const get = (range: { from?: string; to?: string }) => api.get<ReportData>(`/reports/module/${module}`, { params: { ...range, cabang_id, basis } }).then((r) => r.data);
    setData(null);
    Promise.all([get({ from, to }), before ? get(before) : null])
      .then(([cur, prev]) => alive && setData({ cur, prev }))
      .catch((e) => {
        if (!alive) return;
        toast.error(errMsg(e));
        setData({ cur: { docs: [], items: [] }, prev: null });
      });
    return () => {
      alive = false;
    };
  }, [f, basis, module, toast]);

  const options = useMemo(() => {
    if (module === 'mediator') return ['TRANSFER', 'CASH'];
    if (module === 'sparepart_stock') return SUMBER_STOK;
    if (module === 'promo') return KONDISI_PROMO;
    if (module === 'service_activity') return mod.headerFields.find((x) => x.name === 'kategori_kegiatan')?.options || [];
    const list = (data && EXTRA_OPTIONS[module]?.(data.cur)) || [];
    // Pilihan terpilih tetap tersedia walau tidak ada transaksinya di periode ini
    return extra && !list.includes(extra) ? [extra, ...list] : list;
  }, [module, mod, data, extra]);

  const rep = useMemo(() => (data ? buildReport(module, data.cur, extra, data.prev) : null), [data, module, extra]);
  const prev = useMemo(() => (data?.prev ? buildReport(module, data.prev, extra) : null), [data, module, extra]);

  return (
    <ReportView
      id={module}
      title={TITLES[module]}
      filter={f}
      onFilter={setF}
      scopeExtra={[basisOptions && `berdasarkan ${basisOptions.find((b) => b.value === basis)!.label.toLowerCase()}`, extra]}
      rep={rep}
      prev={prev}
      rowPath={() => mod.path}
      filterExtra={
        <>
          <select className="input" aria-label={EXTRA_ALL[module]} value={extra} onChange={(e) => setExtra(e.target.value)}>
            <option value="">{EXTRA_ALL[module]}</option>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {basisOptions && (
            <select className="input" aria-label="Dasar tanggal" value={basis} onChange={(e) => setBasis(e.target.value as Basis)}>
              {basisOptions.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          )}
        </>
      }
    />
  );
}
