import { MODULE_LIST, ROLE_LABELS, ROLES } from '../../shared/config';
import { PageHeader } from '../components/ui';

export default function UserGuide() {
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="Panduan Penggunaan" />
      <div className="card space-y-2 p-5 text-sm">
        <h3 className="text-base font-semibold">Alur umum</h3>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Admin Cabang membuat pengajuan (bisa disimpan sebagai <b>Draft</b>), lalu klik <b>Ajukan</b>.</li>
          <li>Approver menerima notifikasi WhatsApp dan badge di menu. Buka <b>Approval Center</b> untuk melihat dokumen yang menunggu Anda.</li>
          <li>Approver dapat <b>Setujui</b>, <b>Revisi</b> (kembali ke Draft dengan catatan), atau <b>Tolak</b> (dengan alasan). Kabeng dapat memverifikasi item per baris.</li>
          <li>Jika cabang mengaktifkan <b>Approval ADH</b>, dokumen melewati ADH setelah Kabeng.</li>
          <li>Dokumen berstatus <b>Selesai</b> siap dicetak (tombol Cetak) lengkap dengan tanda tangan digital.</li>
          <li>Cancel Invoice yang selesai wajib diisi <b>Nomor Invoice Pengganti</b>; jika belum, pengajuan baru diblokir.</li>
          <li>Super Admin dapat melakukan <b>Rollback</b> status (maks. 15 hari) dan <b>Impersonasi</b> user.</li>
        </ol>
      </div>
      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 text-base font-semibold">Alur persetujuan per modul</h3>
        <table className="tbl">
          <thead><tr><th>Modul</th><th>Tahapan</th></tr></thead>
          <tbody>
            {MODULE_LIST.map((m) => (
              <tr key={m.key}><td className="font-medium">{m.title}</td><td>{m.noDraft ? '' : 'Draft → '}{m.steps[0].label} → [{m.steps.slice(1).map((s) => s.label + (s.adhOnly ? ' (jika aktif)' : '')).join(' + ')}] → Selesai</td></tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">Tahap di dalam [ ] berjalan paralel setelah Kepala Bengkel menyetujui: boleh disetujui siapa saja lebih dulu dan bersamaan. Dokumen selesai setelah semua tahap tersebut menyetujui.</p>
      </div>
      <div className="card p-5 text-sm">
        <h3 className="mb-2 text-base font-semibold">Role</h3>
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">{ROLES.map((r) => <li key={r}><code className="text-xs">{r}</code> — {ROLE_LABELS[r]}</li>)}</ul>
      </div>
    </div>
  );
}
