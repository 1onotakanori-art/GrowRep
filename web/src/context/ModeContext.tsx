import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { getDailyDateKeyJST } from '../lib/daily-mission';
import { isFreeRaidDay } from '../lib/free-raid';
import { initialMode } from '../lib/last-mode';
import type { Mode } from '../lib/types';

interface ModeCtx {
  mode: Mode;
  setMode: (m: Mode) => void;
  /** データ再取得を促すためのトークン。更新ボタン等でインクリメントする。 */
  refreshToken: number;
  refresh: () => void;
}

const Ctx = createContext<ModeCtx | null>(null);
const STORAGE_KEY = 'growrep_last_mode';
/** レイドを覚えていなかった版の控え。新しい控えが無いときだけ読む */
const OLD_STORAGE_KEY = 'growrep_mode';

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>(() =>
    initialMode(
      localStorage.getItem(STORAGE_KEY),
      localStorage.getItem(OLD_STORAGE_KEY),
      isFreeRaidDay(getDailyDateKeyJST()),
    ),
  );
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, mode);
  }, [mode]);

  const setMode = useCallback((m: Mode) => setModeState(m), []);
  const refresh = useCallback(() => setRefreshToken((t) => t + 1), []);

  return (
    <Ctx.Provider value={{ mode, setMode, refreshToken, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function useMode(): ModeCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMode must be used within ModeProvider');
  return ctx;
}
