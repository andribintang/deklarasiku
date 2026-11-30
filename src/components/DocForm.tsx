import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** Daftar cabang (dipakai filter, form, dan manajemen). */
export function useCabangList() {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    api.get('/master/cabang').then((r) => setList(r.data)).catch(() => {});
  }, []);
  return list;
}
