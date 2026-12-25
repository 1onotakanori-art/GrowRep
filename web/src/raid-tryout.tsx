// 年末年始レイドのお試しページ（下見用のブランチだけに置く）。
// 本番と同じ画面部品と計算を使い、ログインもデータの読み書きもしない。
// ?m=腕立て,ディップス,懸垂,膝コロ,スクワット で自分の個人倍率を渡せる。
import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthContext, type AuthCtx } from './context/AuthContext';
import { DataContext, type DataCtx } from './context/DataContext';
import FreeRaidPanel from './features/raid/FreeRaidPanel';
import FreeRaidScore from './features/raid/FreeRaidScore';
import styles from './shell/AppShell.module.css';
import raid from './features/raid/FreeRaid.module.css';
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
} from './lib/free-raid';
import { previewInput } from './lib/free-raid-preview';
import type { FreeExerciseMap, UserData } from './lib/types';

const ME = 'me';
const USERS = { [ME]: { userName: 'あなた' } } as unknown as Record<string, UserData>;
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as unknown as FreeExerciseMap;

const mine = (new URLSearchParams(window.location.search).get('m') || '')
  .split(',')
  .map(Number);
const CONFIG = sanitizeFreeRaidConfig({
  ...defaultFreeRaidConfig(),
  personal: { [ME]: Object.fromEntries(FREE_RAID_SLOTS.map((s, i) => [s.id, mine[i]])) },
});

const build = () =>
  buildFreeRaidState({
    ...previewInput(USERS, CONFIG),
    userId: ME,
    exercises: resolveFreeRaidExercises(EXERCISES, CONFIG),
  });

function Tryout() {
  const [state, setState] = useState(build);
  const [score, setScore] = useState(false);
  const reloadDailyMission = useCallback(async () => setState(build()), []);
  return (
    <AuthContext.Provider value={{ user: { uid: ME } } as unknown as AuthCtx}>
      <DataContext.Provider
        value={{ freeExercises: EXERCISES, reloadDailyMission } as unknown as DataCtx}
      >
        <div className={`app-shell ${styles.shell} mode-raid`}>
          <main className={styles.main}>
            <button
              type="button"
              className={raid.switch}
              onClick={() => setScore((v) => !v)}
            >
              {score ? 'デイリータブの画面へ' : '得点タブの画面を見る'}
            </button>
            {score ? <FreeRaidScore state={state} /> : <FreeRaidPanel state={state} />}
          </main>
        </div>
      </DataContext.Provider>
    </AuthContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <Tryout />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
