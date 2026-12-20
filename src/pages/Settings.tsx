import { useEffect, useState } from 'react';
import { api, errMsg } from '../lib/api';
import { cn, formatDate } from '../lib/utils';
import DataTable from '../components/DataTable';
import { FieldInput } from '../components/FieldInput';
import { Button, PageHeader, PasswordInput, useToast } from '../components/ui';
import BrandingSettings from '../components/BrandingSettings';
import SmtpSettings from '../components/SmtpSettings';
import { useAuth } from '../context/AuthContext';

export default function Settings() {
  const toast = useToast();
  const { user } = useAuth();
  const [company, setCompany] = useState<any>({});
  const [wa, setWa] = useState<any>({});
  const [queue, setQueue] = useState<any[] | null>(null);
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
      {user?.role === 'SUPER_ADMIN' && <BrandingSettings />}
      {user?.role === 'SUPER_ADMIN' && <SmtpSettings />}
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
            <PasswordInput className="font-mono" autoComplete="new-password" spellCheck={false} data-lpignore="true" data-1p-ignore value={wa.token || ''} onChange={(e) => setWa({ ...wa, token: e.target.value })} /></div>
          <div><label className="label">No. WA Super Admin</label><input className="input" value={wa.superPhoneNumber || ''} onChange={(e) => setWa({ ...wa, superPhoneNumber: e.target.value })} /></div>
          <div><label className="label">Jeda Kirim (detik)</label><input type="number" min={1} className="input" value={wa.sendDelaySeconds ?? 5} onChange={(e) => setWa({ ...wa, sendDelaySeconds: Number(e.target.value) })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!wa.isEnabled} onChange={(e) => setWa({ ...wa, isEnabled: e.target.checked })} /> Aktifkan pengiriman WA otomatis</label>
        </div>
        <div className="mt-4 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!wa.replyApproval} onChange={(e) => setWa({ ...wa, replyApproval: e.target.checked })} /> Approval lewat balasan WA</label>
          <p className="mt-1 text-xs text-slate-500">Approver cukup membalas <b>SETUJU &lt;nomor&gt;</b> atau <b>TOLAK &lt;nomor&gt; alasan</b>. Nomor pengirim harus sama dengan No. HP di profil user yang sedang ditunggu approval-nya. Ceklis item Kepala Bengkel tetap di aplikasi.</p>
          <label className="label mt-3">URL Webhook (isi di dashboard Fonnte &gt; Device &gt; Edit &gt; Webhook)</label>
          <div className="flex gap-2">
            <input readOnly className="input font-mono text-xs" value={wa.webhookUrl || ''} onFocus={(e) => e.target.select()} />
            <Button variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(wa.webhookUrl || ''); toast.success('URL disalin'); } catch { toast.error('Gagal menyalin, salin manual'); } }}>Salin</Button>
          </div>
          <p className="mt-1 text-xs text-slate-500">URL ini rahasia. Bila bocor, klik <button type="button" className="underline" onClick={() => run('r', () => api.post('/settings/whatsapp', { ...wa, regenerateSecret: true }))}>buat URL baru</button> lalu perbarui di Fonnte.</p>
        </div>
        <div className="mt-4 flex gap-2">
          <Button loading={busy === 'w'} onClick={() => run('w', () => api.post('/settings/whatsapp', wa))}>Simpan</Button>
          <Button variant="secondary" loading={busy === 'k'} onClick={async () => { setBusy('k'); try { const r = await api.post('/settings/whatsapp/check', { token: wa.token }); setCheck(r.data); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } }}>Cek Koneksi Perangkat</Button>
        </div>
        {check && (
          <div className={cn('mt-3 rounded-lg border p-3 text-sm', check.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300' : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300')}>
            <div className="font-semibold">{check.ok ? 'Terhubung' : 'Belum bisa mengirim'}{check.tokenType && <span className="ml-2 rounded bg-white/60 px-1.5 py-0.5 text-[11px] font-medium dark:bg-black/20">{check.tokenType === 'device' ? 'Token perangkat' : 'Token akun'}</span>}</div>
            <div className="mt-1">{check.message}</div>
            {check.tokenType === 'device' && (
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                <div>Nomor: <b>{check.device || '-'}</b></div>
                <div>Nama: <b>{check.name || '-'}</b></div>
                <div>Status: <b>{check.device_status || '-'}</b></div>
                <div>Kuota: <b>{check.quota ?? '-'}</b>{check.package ? ` (${check.package})` : ''}</div>
              </div>
            )}
            {check.tokenType === 'account' && Array.isArray(check.devices) && check.devices.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs">
                {check.devices.map((d: any, i: number) => <li key={i}>{d.name || '-'} • {d.device} • {d.status}</li>)}
              </ul>
            )}
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer opacity-70">Respons mentah Fonnte</summary>
              <pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-900 p-3 text-emerald-300">{JSON.stringify(check.raw ?? check, null, 2)}</pre>
            </details>
          </div>
        )}
        <h4 className="mb-2 mt-5 text-sm font-semibold">Antrean WA terbaru {(wa.queue || []).map((s: any) => `• ${s.status}: ${s.n}`).join(' ')}</h4>
        <DataTable
          id="wa_queue"
          rows={queue}
          rowKey={(r) => r.id}
          exportName="Antrean_WA"
          maxHeight="50vh"
          pageSizes={[10, 25, 50]}
          defaultSort={{ key: 'created_at', dir: 'desc' }}
          columns={[
            { key: 'created_at', header: 'Waktu', render: (r) => <span className="whitespace-nowrap text-xs">{formatDate(r.created_at, true)}</span> },
            { key: 'to_number', header: 'Tujuan', className: 'whitespace-nowrap font-mono text-xs' },
            { key: 'trigger_event', header: 'Trigger', className: 'text-xs' },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', r.status === 'SENT' ? 'bg-emerald-100 text-emerald-800' : r.status === 'FAILED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>{r.status}</span>
              ),
            },
            { key: 'message', header: 'Pesan', render: (r) => <div className="max-w-md truncate text-xs" title={r.message}>{r.message}</div> },
          ]}
        />
      </div>
    </div>
  );
}
