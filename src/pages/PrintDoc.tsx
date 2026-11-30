import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { formatCurrency, formatDate, statusLabel } from '../lib/utils';
import { MODULES, ROLE_LABELS, type ModuleKey } from '../../shared/config';
import { displayValue, useLookup } from '../components/FieldInput';
import { Button, Spinner } from '../components/ui';

function V({ f, v }: { f: any; v: any }) {
  const rows = useLookup(f.type === 'lookup' ? f.lookup : undefined);
  return <>{displayValue(f, v, rows)}</>;
}

/** Cetak formulir resmi A4 dengan tanda tangan digital approver */
export default function PrintDoc() {
  const { module, id } = useParams();
  const mod = MODULES[module as ModuleKey];
  const [data, setData] = useState<any>(null);
  const [company, setCompany] = useState<any>({});
  useEffect(() => {
    api.get(`/tx/${module}/${id}`).then((r) => setData(r.data));
    api.get('/public/bootstrap').then((r) => setCompany(r.data.company));
  }, [module, id]);
  if (!mod) return <div className="p-6">Modul tidak dikenal</div>;
  if (!data) return <Spinner />;
  const { doc, items, logs, submitter, steps } = data;
  const signers = [
    { label: 'Diajukan oleh', name: submitter?.display_name, role: 'Pemohon', sig: submitter?.signature, at: doc.submitted_at },
    ...steps.map((s: any) => {
      const l = logs.filter((x: any) => x.action === 'APPROVE' && x.status_from === s.status);
      const last = l.at(-1);
      return { label: `Disetujui ${s.label}`, name: l.map((x: any) => x.user_name).join(' & '), role: last ? ROLE_LABELS[last.role as keyof typeof ROLE_LABELS] : s.label, sig: last?.signature, at: last?.created_at };
    }),
  ];
  const printIt = () => {
    api.post(`/tx/${module}/${id}/print`).catch(() => {});
    window.print();
  };
  return (
    <div className="min-h-full bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end gap-2">
        <Button variant="secondary" onClick={() => window.close()}>Tutup</Button>
        <Button onClick={printIt}>Cetak / Simpan PDF</Button>
      </div>
      <div className="print-page mx-auto w-[210mm] bg-white p-[12mm] text-[11px] text-black shadow-lg">
        <div className="mb-4 flex items-center justify-between border-b-2 border-black pb-3">
          <div className="flex items-center gap-3">
            {company.logoUrl && <img src={company.logoUrl} alt="" className="h-12" />}
            <div>
              <div className="text-base font-bold">{company.name || 'Bintang Motor'}</div>
              <div>{company.address}</div>
              <div>{company.phone}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase">{mod.title}</div>
            <div className="font-mono">{doc[mod.numberField]}</div>
            <div>Status: <b>{statusLabel(doc.status)}</b></div>
          </div>
        </div>
        <table className="mb-4 w-full">
          <tbody>
            <tr><td className="w-40 py-0.5">Cabang</td><td>: {doc.cabang_name}</td></tr>
            <tr><td className="py-0.5">Pemohon</td><td>: {doc.nama_admin}</td></tr>
            {mod.headerFields.filter((f) => f.name !== mod.numberField && f.type !== 'file').map((f) => (
              <tr key={f.name}><td className="py-0.5 align-top">{f.label}</td><td className="whitespace-pre-wrap">: <V f={f} v={doc[f.name]} /></td></tr>
            ))}
          </tbody>
        </table>
        {mod.itemFields && (
          <table className="mb-4 w-full border-collapse">
            <thead>
              <tr>
                <th className="border border-black p-1">No</th>
                {mod.itemFields.filter((f) => f.name !== 'kategori_id').map((f) => <th key={f.name} className="border border-black p-1">{f.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {items.filter((it: any) => it.is_approved).map((it: any, i: number) => (
                <tr key={it.id}>
                  <td className="border border-black p-1 text-center">{i + 1}</td>
                  {mod.itemFields!.filter((f) => f.name !== 'kategori_id').map((f) => (
                    <td key={f.name} className={`border border-black p-1 ${['money', 'number', 'percent'].includes(f.type) ? 'text-right' : ''}`}><V f={f} v={it[f.name]} /></td>
                  ))}
                </tr>
              ))}
              <tr>
                <td colSpan={mod.itemFields.filter((f) => f.name !== 'kategori_id').length} className="border border-black p-1 text-right font-bold">TOTAL</td>
                <td className="border border-black p-1 text-right font-bold">{formatCurrency(doc[mod.totalField])}</td>
              </tr>
            </tbody>
          </table>
        )}
        <div className="mt-8 grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(signers.length, 5)}, 1fr)` }}>
          {signers.map((s, i) => (
            <div key={i} className="text-center">
              <div className="mb-1">{s.label}</div>
              <div className="flex h-16 items-center justify-center">{s.sig ? <img src={s.sig} alt="ttd" className="max-h-16" /> : s.name ? <span className="text-[9px] italic text-slate-500">(tanda tangan elektronik)</span> : null}</div>
              <div className="border-t border-black pt-0.5 font-bold">{s.name || '...................'}</div>
              <div className="text-[9px]">{s.role}</div>
              <div className="text-[9px]">{s.at ? formatDate(s.at, true) : ''}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 text-[9px] text-slate-500">Dicetak dari System Approval Bintang Motor pada {new Date().toLocaleString('id-ID')}</div>
      </div>
    </div>
  );
}
