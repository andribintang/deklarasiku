// Aturan password: dipakai server (wajib) dan form di browser (pesan lebih cepat).

export const PASSWORD_MIN = 8;

/** Password yang terlalu umum / pernah dipakai sebagai password awal bersama. */
const COMMON = new Set(
  [
    'bintang123', 'bintang1234', 'bintangmotor', 'bintangmotor1', 'bintangmotor123', 'bintang2026', 'bintang2025',
    'password', 'password1', 'password123', 'passw0rd', 'admin123', 'admin1234', 'administrator', 'superadmin',
    '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '11223344',
    'qwerty123', 'qwertyuiop', 'asdfghjk', 'abcd1234', 'abc12345', 'iloveyou', 'welcome1', 'bismillah',
    'indonesia', 'jakarta123', 'honda123', 'yamaha123',
  ].map((s) => s.toLowerCase()),
);

/** Pesan kesalahan bila password tidak memenuhi aturan, atau null bila aman. */
export function passwordProblem(pw: string, email?: string | null): string | null {
  const p = String(pw || '');
  if (p.length < PASSWORD_MIN) return `Password minimal ${PASSWORD_MIN} karakter`;
  if (p.length > 72) return 'Password maksimal 72 karakter';
  const low = p.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(p)) return 'Password terlalu mudah ditebak, gunakan kombinasi lain';
  if (!/[a-z]/i.test(p) || !/\d/.test(p)) return 'Password harus berisi huruf dan angka';
  const local = String(email || '').toLowerCase().split('@')[0];
  if (local && local.length >= 4 && low.includes(local)) return 'Password tidak boleh memuat nama email Anda';
  return null;
}
