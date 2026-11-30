import { useEffect, useMemo, useState } from 'react';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { ROLE_LABELS, ROLES } from '../../shared/config';
import { Button, PageHeader, Spinner, useToast } from '../components/ui';

const VARS = ['no_pengajuan', 'cabang', 'nama_admin', 'tanggal', 'total', 'status', 'approver', 'notes', 'modul', 'link', 'no_invoice', 'nama_konsumen', 'no_polisi', 'alasan_cancel'];
const SAMPLE: Record<string, string> = {
  no_pengajuan: 'DKB-JKT/2611/0001', cabang: 'BINTANG MOTOR JAKARTA', nama_admin: 'Budi', tanggal: '2026-11-30', total: 'Rp 1.250.000',
  status: 'Menunggu Kabeng', approver: 'Andi (KABENG)', notes: 'Mohon lampirkan nota', modul: 'Deklarasi Bengkel', link: location.origin,
  no_invoice: 'INV-001234', nama_konsumen: 'PT MAJU JAYA', no_polisi: 'B 1234 XYZ', alasan_cancel: 'SALAH INPUT',
};
const render = (c: string) => c.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, k) => SAMPLE[k.toLowerCase()] ?? '-');

export default function TemplateWA() {
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [cur, setCur] = useState<any>(null);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => api.get('/templates').then((r) => { setList(r.data); setCur((c: any) => r.data.find((t: any) => t.trigger_event === c?.trigger_event) || r.data[0]); });
  useEffect(() => { load(); }, []);
  const groups = useMemo(() => {
    const g: Record<string, any[]> = {};
    for (const t of list || []) (g[t.category] ||= []).push(t);
    return g;
  }, [list]);
  const run = async (k: string, fn: () => Promise<any>, ok: string) => {
    setBusy(k);
    try { const r = await fn(); toast.success(typeof ok === 'string' ? ok : 'OK'); load(); return r; } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); }
  };
  if (!list) return <Spinner />;
  return (
    <div>
      <PageHeader title="Template WhatsApp" subtitle={`${list.length} event trigger notifikasi`}
        actions={<>
          <Button variant="secondary" loading={busy === 's'} onClick={() => run('s', () => api.post('/templates/sync'), 'Template baru disinkronkan')}>Sinkron Template Baru</Button>
          <Button variant="danger" loading={busy === 'r'} onClick={() => confirm('Kembalikan semua template ke standar? Editan akan hilang.') && run('r', () => api.post('/templates/reset'), 'Template direset')}>Reset Standar</Button>
        </>} />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr_320px]">
        <div className="card max-h-[70vh] overflow-y-auto p-2">
          {Object.entries(groups).map(([g, ts]) => (
            <div key={g} className="mb-2">
              <div className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">{g}</div>
              {ts.map((t) => (
                <button key={t.trigger_event} onClick={() => setCur(t)} className={cn('block w-full rounded-lg px-2 py-1.5 text-left text-sm', cur?.trigger_event === t.trigger_event ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800')}>
                  {t.name}
                  <div className={cn('font-mono text-[10px]', cur?.trigger_event === t.trigger_event ? 'text-white/70' : 'text-slate-400')}>{t.trigger_event}</div>
                </button>
              ))}
            </div>
          ))}
        </div>
        {cur && (
          <div className="card space-y-3 p-4">
            <div><label className="label">Nama Template</label><input className="input" value={cur.name} onChange={(e) => setCur({ ...cur, name: e.target.value })} /></div>
            <div><label className="label">Isi Pesan</label><textarea className="input min-h-64 font-mono text-xs" value={cur.content} onChange={(e) => setCur({ ...cur, content: e.target.value })} /></div>
            <div className="flex flex-wrap gap-1">{VARS.map((v) => <button key={v} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800" onClick={() => setCur({ ...cur, content: cur.content + `{${v}}` })}>{`{${v}}`}</button>)}</div>
            <div>
              <label className="label">Penerima (role)</label>
              <div className="grid grid-cols-2 gap-1">
                {ROLES.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={cur.allowed_roles.includes(r)} onChange={(e) => setCur({ ...cur, allowed_roles: e.target.checked ? [...cur.allowed_roles, r] : cur.allowed_roles.filter((x: string) => x !== r) })} />
                    {ROLE_LABELS[r]}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500">Kabeng/ADH hanya menerima dari cabangnya; Admin Cabang hanya pemohon asli; role HO menerima semua cabang.</p>
            </div>
            <Button loading={busy === 'save'} onClick={() => run('save', () => api.put(`/templates/${cur.trigger_event}`, cur), 'Template disimpan')}>Simpan Template</Button>
          </div>
        )}
        {cur && (
          <div className="card space-y-3 p-4">
            <div className="label">Live Preview</div>
            <div className="rounded-xl bg-[#e5ddd5] p-3 dark:bg-slate-800">
              <div className="ml-auto max-w-[95%] whitespace-pre-wrap rounded-lg bg-[#dcf8c6] p-2.5 text-xs text-slate-900 shadow">{render(cur.content)}</div>
            </div>
            <label className="label">Nomor uji coba (kosong = nomor Anda)</label>
            <input className="input" placeholder="08xxxxxxxxxx" value={to} onChange={(e) => setTo(e.target.value)} />
            <Button variant="success" className="w-full" loading={busy === 't'} onClick={() => run('t', () => api.post('/templates/test', { to, content: cur.content }), 'Pesan uji coba dikirim')}>Kirim Pesan Uji Coba Sekarang</Button>
          </div>
        )}
      </div>
    </div>
  );
}
