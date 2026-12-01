// Popup "Tambah Vendor baru" dari form pengajuan (Pihak Ke-3 / Spare Part):
// vendor langsung tersimpan di Master Vendor cabang pengajuan dan otomatis terpilih.
import { useEffect, useState } from 'react';
import { Loader2, Store } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn } from '../lib/utils';
import { Button, Modal, useToast } from './ui';
import { clearLookupCache } from './FieldInput';

type Row = Record<string, any>;

export function VendorRegisterModal({
  open,
  initialName,
  cabangId,
  cabangName,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialName: string;
  cabangId: string;
  cabangName?: string;
  onClose: () => void;
  onSaved: (v: Row) => void;
}) {
  const toast = useToast();
  const blank = { name: '', contact_person: '', phone_number: '', address: '' };
  const [f, setF] = useState<Row>(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setF({ ...blank, name: initialName.toUpperCase() });
      setTried(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const missing = { name: !String(f.name).trim() };
  const save = async () => {
    setTried(true);
    if (missing.name) return toast.error('Nama Vendor wajib diisi');
    setBusy(true);
    try {
      const body = {
        name: String(f.name).trim().toUpperCase(),
        contact_person: String(f.contact_person).trim(),
        phone_number: String(f.phone_number).replace(/\D/g, ''),
        address: String(f.address).trim(),
        cabang_id: cabangId ? Number(cabangId) : null,
      };
      const r = await api.post('/master/vendors', body);
      clearLookupCache();
      toast.success('Vendor baru ditambahkan');
      onSaved({ ...body, id: r.data.ids?.[0] });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const input = (k: string, label: string, opts: { req?: boolean; upper?: boolean; ph?: string; digits?: boolean } = {}) => (
    <div>
      <label className="mb-1 block text-sm font-medium">
        {label} {opts.req && <span className="text-red-500">*</span>}
      </label>
      <input
        className={cn('input', tried && opts.req && !String(f[k]).trim() && '!border-red-400 ring-2 ring-red-100')}
        value={f[k]}
        autoFocus={k === 'name'}
        inputMode={opts.digits ? 'numeric' : undefined}
        placeholder={opts.ph}
        onChange={(e) => set(k, opts.digits ? e.target.value.replace(/\D/g, '') : opts.upper ? e.target.value.toUpperCase() : e.target.value)}
      />
    </div>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <span className="flex items-center gap-2">
          <Store className="h-5 w-5 text-brand-700" /> Tambah Vendor Baru
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Simpan & Pilih Vendor
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Vendor disimpan ke Master Vendor cabang <b className="text-slate-700 dark:text-slate-200">{cabangName || '-'}</b> dan langsung terpilih di form.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">{input('name', 'Nama Vendor', { req: true, upper: true })}</div>
        {input('contact_person', 'Contact Person')}
        {input('phone_number', 'No. Telepon', { digits: true, ph: '08xxxxxxxxxx' })}
        <div className="sm:col-span-2">{input('address', 'Alamat')}</div>
      </div>
    </Modal>
  );
}
