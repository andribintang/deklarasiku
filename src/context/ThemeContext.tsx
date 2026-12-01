import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Theme = 'light' | 'dark';
const Ctx = createContext<{ theme: Theme; toggle: () => void; setForceLight: (v: boolean) => void }>({
  theme: 'light',
  toggle: () => {},
  setForceLight: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return (localStorage.getItem('bm_theme') as Theme) || 'light';
    } catch {
      return 'light';
    }
  });
  // Halaman tertentu (login) selalu terang tanpa mengubah pilihan tema user.
  const [forceLight, setForceLight] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark' && !forceLight);
  }, [theme, forceLight]);
  useEffect(() => {
    try {
      localStorage.setItem('bm_theme', theme);
    } catch {
      /* abaikan */
    }
  }, [theme]);
  return (
    <Ctx.Provider value={{ theme, toggle: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), setForceLight }}>
      {children}
    </Ctx.Provider>
  );
}
export const useTheme = () => useContext(Ctx);

/** Paksa tampilan terang selama komponen ini tampil (mis. halaman login). */
export function useForceLight() {
  const { setForceLight } = useTheme();
  useEffect(() => {
    setForceLight(true);
    return () => setForceLight(false);
  }, [setForceLight]);
}
