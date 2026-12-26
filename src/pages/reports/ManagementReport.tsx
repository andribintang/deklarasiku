import { useEffect, useMemo, useState } from 'react';
import { api, errMsg } from '../../lib/api';
import { MODULES, type ModuleKey } from '../../../shared/config';
import { buildManagementReport, managementModules, type ManagementData, type ManagementReport as Report } from '../../../shared/managementReports';
import { previousRange } from '../../../shared/reports';
import { filterParams } from '../ModulePage';
import { useToast } from '../../components/ui';
import ReportView, { DEFAULT_FILTER, FINISH_ONLY } from './ReportView';

const TITLES: Record<Report, string> = {
  branches: 'Rekap Bulanan Cabang',
  accounts: 'Pengeluaran per No. Akun',
  approvals: 'Kinerja Approval',
};
const SUBTITLES: Record<Report, string> = {
  branches: FINISH_ONLY,
  accounts: FINISH_ONLY,
  approvals: 'Periode mengikuti tanggal keputusan approver',
};
const BASIS = [{ value: 'document', label: 'Tanggal Pengajuan' }, { value: 'finished', label: 'Tanggal Selesai' }];

/** Laporan gabungan beberapa modul untuk manajemen (khusus role pusat) */
export default function ManagementReport({ report }: { report: Report }) {
  const toast = useToast();
  const [f, setF] = useState(DEFAULT_FILTER);
  const [extra, setExtra] = useState('');
  const [basis, setBasis] = useState('document');
  const [data, setData] = useState<{ cur: ManagementData; before: ManagementData | null } | null>(null);
  const hasBasis = report !== 'approvals';

  useEffect(() => {
    let alive = true;
    const { from, to, cabang_id } = filterParams(f);
    const range = previousRange(from, to);
    const get = (r: { from?: string; to?: string }) => api.get<ManagementData>(`/reports/management/${report}`, { params: { ...r, cabang_id, basis } }).then((x) => x.data);
    setData(null);
    Promise.all([get({ from, to }), range ? get(range) : null])
      // Antrean selalu kondisi saat ini, jadi tidak punya angka periode sebelumnya
      .then(([cur, before]) => alive && setData({ cur, before: before && { ...before, pending: undefined } }))
      .catch((e) => {
        if (!alive) return;
        toast.error(errMsg(e));
        setData({ cur: { modules: [], rows: [] }, before: null });
      });
    return () => {
      alive = false;
    };
  }, [f, basis, report, toast]);

  const rep = useMemo(() => (data ? buildManagementReport(report, data.cur, { extra, before: data.before, basis }) : null), [data, report, extra, basis]);
  const prev = useMemo(() => (data?.before ? buildManagementReport(report, data.before, { extra, basis }) : null), [data, report, extra, basis]);
  const options = data ? managementModules(report, data.cur) : [];

  return (
    <ReportView
      id={`management_${report}`}
      title={TITLES[report]}
      subtitle={SUBTITLES[report]}
      filter={f}
      onFilter={setF}
      scopeExtra={[hasBasis && `berdasarkan ${BASIS.find((b) => b.value === basis)!.label.toLowerCase()}`, extra]}
      rep={rep}
      prev={prev}
      rowPath={(r) => MODULES[r.module as ModuleKey].path}
      filterExtra={
        <>
          {report !== 'branches' && (
            <select className="input" aria-label="Semua Modul" value={extra} onChange={(e) => setExtra(e.target.value)}>
              <option value="">Semua Modul</option>
              {(extra && !options.includes(extra) ? [extra, ...options] : options).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          )}
          {hasBasis && (
            <select className="input" aria-label="Dasar tanggal" value={basis} onChange={(e) => setBasis(e.target.value)}>
              {BASIS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          )}
        </>
      }
    />
  );
}
