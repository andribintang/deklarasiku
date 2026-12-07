// Popup "Tambah Item Spare Part baru" dari rincian item (Pembelian Spare Part / Input Stok Spare Part):
// item tersimpan di Master Spare Part lalu langsung mengisi baris item. Part Number dicek ganda
// (abaikan huruf besar/kecil & spasi) saat diketik dan sekali lagi di server saat disimpan.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Package } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { cn, formatCurrency } from '../lib/utils';
import { normPartNumber } from '../../shared/masters';
import { Button, Modal, useToast } from './ui';
import { clearLookupCache, FieldInput } from './FieldInput';

type Row = Record<string, any>;

export function PartRegisterModal({
  open,
  initialPartNumber,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialPartNumber: string;
  onClose: () => void;
  /** row = data master_parts (baru dibuat, atau yang sudah ada bila user memilih "Gunakan item ini") */
  onSaved: (row: Row, existed: boolean) => void;
}) {
  const toast = useToast();
  const blank = { part_number: '', description: '', het: '', cost: '' };
  const [f, setF] = useState<Row>(blank);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  /** Item master dengan Part Number sama (null = belum ada / belum dicek) */
  const [dup, setDup] = useState<Row | null>(null);
  const [checkedPn, setCheckedPn] = useState('');
  const seq = useRef(0);

  useEffect(() => {
    if (open) {
      setF({ ...blank, part_number: normPartNumber(initialPartNumber) });
      setTried(false);
      setDup(null);
      setCheckedPn('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pn = normPartNumber(f.part_number);
  // Cek ganda saat Part Number diketik (debounce)
  useEffect(() => {
    if (!open) return;
    setDup(null);
    setCheckedPn('');
    if (!pn) return;
    const my = ++seq.current;
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.get('/master/_parts/check', { params: { part_number: pn } });
        if (my !== seq.current) return;
        setDup(r.data.exists ? r.data.existing : null);
        setCheckedPn(pn);
      } catch {
        /* cek ulang tetap dilakukan server saat simpan */
      } finally {
        if (my === seq.current) setChecking(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [pn, open]);

  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const missing = { part_number: !pn, description: !String(f.description).trim(), het: f.het === '' || f.het === null };

  const save = async () => {
    setTried(true);
    if (dup) return toast.error(`Part Number ${dup.part_number} sudah ada di sistem`);
    if (missing.part_number || missing.description || missing.het) return toast.error('Lengkapi Part Number, Deskripsi, dan HET');
    setBusy(true);
    try {
      const body = {
        part_number: pn,
        description: String(f.description).trim().toUpperCase(),
        het: Number(f.het) || 0,
        cost: f.cost === '' ? 0 : Number(f.cost) || 0,
      };
      const r = await api.post('/master/master_parts', body);
      clearLookupCache();
      toast.success(`Item ${pn} ditambahkan ke Master Spare Part`);
      onSaved({ ...body, id: r.data.ids?.[0] }, false);
    } catch (e: any) {
      const ex = e?.response?.data?.existing;
      if (ex) {
        setDup(ex);
        setCheckedPn(pn);
      }
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const useExisting = () => {
    if (!dup) return;
    toast.success(`Memakai item ${dup.part_number} yang sudah ada di sistem`);
    onSaved(dup, true);
  };

  const label = (text: string, req?: boolean) => (
    <label className="mb-1 block text-sm font-medium">
      {text} {req && <span className="text-red-500">*</span>}
    </label>
  );
  const bad = (k: keyof typeof missing) => tried && missing[k];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={
        <span className="flex items-center gap-2">
          <Package className="h-5 w-5 text-brand-700" /> Tambah Item Spare Part Baru
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={save} disabled={busy || !!dup}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Simpan & Pakai Item
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">
        Item disimpan ke <b className="text-slate-700 dark:text-slate-200">Master Spare Part</b> (berlaku untuk semua cabang) dan langsung mengisi baris item di form.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {label('Part Number', true)}
          <div className="relative">
            <input
              className={cn('input pr-9 font-mono uppercase', (bad('part_number') || dup) && '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40')}
              value={f.part_number}
              autoFocus
              placeholder="Contoh: 06455K59A71"
              onChange={(e) => set('part_number', e.target.value.toUpperCase().replace(/\s+/g, ''))}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
              ) : dup ? (
                <AlertTriangle className="h-4 w-4 text-red-500" />
              ) : pn && checkedPn === pn ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : null}
            </span>
          </div>
          {!dup && pn && checkedPn === pn && <div className="mt-1 text-xs text-emerald-600">Part Number belum ada di sistem, bisa ditambahkan.</div>}
          {dup && (
            <div role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900/50 dark:bg-red-950/40">
              <div className="flex items-start gap-2 font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Item sudah ada di sistem. Part Number tidak boleh ganda.</span>
              </div>
              <div className="mt-2 rounded-md bg-white p-2.5 text-xs dark:bg-slate-900">
                <div className="font-mono text-sm font-semibold">{dup.part_number}</div>
                <div className="text-slate-600 dark:text-slate-300">{dup.description || '-'}</div>
                <div className="mt-1 flex gap-4 text-slate-500">
                  <span>HET {formatCurrency(dup.het)}</span>
                  <span>Cost {formatCurrency(dup.cost)}</span>
                </div>
              </div>
              <Button className="mt-2 w-full" variant="secondary" onClick={useExisting}>
                Gunakan item ini
              </Button>
            </div>
          )}
        </div>
        <div className="sm:col-span-2">
          {label('Deskripsi', true)}
          <input
            className={cn('input', bad('description') && '!border-red-400 ring-2 ring-red-100 dark:ring-red-900/40')}
            value={f.description}
            disabled={!!dup}
            placeholder="Nama / deskripsi part"
            onChange={(e) => set('description', e.target.value.toUpperCase())}
          />
        </div>
        <div>
          {label('HET (Harga Jual)', true)}
          <FieldInput field={{ name: 'het', label: 'HET', type: 'money' }} value={f.het} invalid={bad('het')} disabled={!!dup} onChange={(v) => set('het', v)} />
        </div>
        <div>
          {label('Cost (Harga Beli)')}
          <FieldInput field={{ name: 'cost', label: 'Cost', type: 'money' }} value={f.cost} disabled={!!dup} onChange={(v) => set('cost', v)} />
        </div>
      </div>
    </Modal>
  );
}
