import { useEffect, useState } from 'react';
import { api, errMsg } from '../lib/api';
import { formatDate } from '../lib/utils';
import { FieldInput } from '../components/FieldInput';
import { Button, PageHeader, useToast } from '../components/ui';

export default function Settings() {
  const toast = useToast();
  const [company, setCompany] = useState<any>({});
  const [wa, setWa] = useState<any>({});
  const [queue, setQueue] = useState<any[]>([]);
  const [check, setCheck] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const load = () => {
    api.get('/settings/company').then((r) => setCompany(r.data));
    api.get('/settings/whatsapp').then((r) => setWa(r.data));
    api.get('/settings/whatsapp/queue').then((r) => setQueue(r.data));
  };
  useEffect(load, []);
  const run = async (k: string, fn: () => Promise<any>) => {
    setBusy(k);
    try { await fn(); toast.success('Tersimpan'); load(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); }
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Pengaturan" />
      <div className="card p-5">
        <h3 className="mb-3 font-semibold">Identitas Perusahaan (kop cetak)</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className="label">Nama Perusahaan</label><input className="input" value={company.name || ''} onChange={(e) => setCompany({ ...company, name: e.target.value })} /></div>
          <div><label className="label">Telepon</label><input className="input" value={company.phone || ''} onChange={(e) => setCompany({ ...company, phone: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Alamat</label><input className="input" value={company.address || ''} onChange={(e) => setCompany({ ...company, address: e.target.value })} /></div>
          <div><label className="label">Logo</label><FieldInput field={{ name: 'logoUrl', label: 'Logo', type: 'file' }} value={company.logoUrl} onChange={(v) => setCompany({ ...company, logoUrl: v })} /></div>
        </div>
        <Button className="mt-4" loading={busy === 'c'} onClick={() => run('c', () => api.post('/settings/company', company))}>Simpan</Button>
      </div>

      <div className="card p-5">
        <h3 className="mb-3 font-semibold">WhatsApp Gateway (Fonnte)</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Token Fonnte {wa.envTokenSet && <span className="normal-case text-emerald-600">(fallback dari .env tersedia)</span>}</label>
            <input className="input font-mono" value={wa.token || ''} onChange={(e) => setWa({ ...wa, token: e.target.value })} /></div>
          <div><label className="label">No. WA Super Admin</label><input className="input" value={wa.superPhoneNumber || ''} onChange={(e) => setWa({ ...wa, superPhoneNumber: e.target.value })} /></div>
          <div><label className="label">Jeda Kirim (detik)</label><input type="number" min={1} className="input" value={wa.sendDelaySeconds ?? 5} onChange={(e) => setWa({ ...wa, sendDelaySeconds: Number(e.target.value) })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!wa.isEnabled} onChange={(e) => setWa({ ...wa, isEnabled: e.target.checked })} /> Aktifkan pengiriman WA otomatis</label>
        </div>
        <div className="mt-4 flex gap-2">
          <Button loading={busy === 'w'} onClick={() => run('w', () => api.post('/settings/whatsapp', wa))}>Simpan</Button>
          <Button variant="secondary" loading={busy === 'k'} onClick={async () => { setBusy('k'); try { const r = await api.post('/settings/whatsapp/check', { token: wa.token }); setCheck(r.data); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } }}>Cek Koneksi Perangkat</Button>
        </div>
        {check && <pre className="mt-3 max-h-48 overflow-auto rounded bg-slate-900 p-3 text-xs text-emerald-300">{JSON.stringify(check, null, 2)}</pre>}
        <h4 className="mb-2 mt-5 text-sm font-semibold">Antrean WA terbaru {(wa.queue || []).map((s: any) => `• ${s.status}: ${s.n}`).join(' ')}</h4>
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="tbl"><thead><tr><th>Waktu</th><th>Tujuan</th><th>Trigger</th><th>Status</th><th>Pesan</th></tr></thead>
            <tbody>{queue.map((qq) => <tr key={qq.id}><td className="whitespace-nowrap text-xs">{formatDate(qq.created_at, true)}</td><td>{qq.to_number}</td><td className="text-xs">{qq.trigger_event}</td><td className="text-xs font-semibold">{qq.status}</td><td className="max-w-md truncate text-xs" title={qq.message}>{qq.message}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
