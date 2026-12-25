// 年末年始レイドのお試しページ（下見用のブランチだけに置く）。
// 本番と同じ画面部品と計算を使い、ログインもデータの読み書きもしない。
// ヘッダーと下のナビも本番の部品を置き、1画面に収まるかを確かめられるようにする。
// ?frame=390x664 を付けると、その大きさのスマホの枠に入れて見せる（撮影用）。
// ?m=腕立て,ディップス,懸垂,膝コロ,スクワット で自分の個人倍率を渡せる。
import { StrictMode, useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthContext, type AuthCtx } from './context/AuthContext';
import { DataContext, type DataCtx } from './context/DataContext';
import { ModeProvider } from './context/ModeContext';
import Header from './shell/Header';
import BottomNav, { type NavKey } from './shell/BottomNav';
import MultiSetInput from './features/daily/MultiSetInput';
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

/** いつものデイリーの入力欄だけを、見本の数字で試す */
function DailyInputTryout() {
  const [total, setTotal] = useState(0);
  return (
    <div className="fade-in">
      <p className={raid.preview}>
        いつものデイリーミッションの入力欄です。目標42回の見本で、記録には残りません。
      </p>
      <MultiSetInput
        unit="回"
        baseTotal={total}
        goal={42}
        goalLabel="目標"
        busy={false}
        note="入力した回数は、セットごとに1件ずつフリーモードに投稿されます。"
        onSubmit={async (values) => {
          setTotal((t) => t + values.reduce((a, b) => a + b, 0));
          return true;
        }}
      />
    </div>
  );
}

function Tryout() {
  const [state, setState] = useState(build);
  const [nav, setNav] = useState<NavKey>('daily');
  const reloadDailyMission = useCallback(async () => setState(build()), []);
  const go = (k: NavKey) => {
    setNav(k);
    window.scrollTo(0, 0);
  };
  return (
    <AuthContext.Provider
      value={{ user: { uid: ME }, userData: { userName: 'あなた' } } as unknown as AuthCtx}
    >
      <DataContext.Provider
        value={{ freeExercises: EXERCISES, reloadDailyMission } as unknown as DataCtx}
      >
        <div className={`app-shell ${styles.shell} mode-raid`}>
          <Header onOpenProfile={() => {}} />
          <main className={styles.main}>
            {nav === 'daily' ? (
              <>
                <FreeRaidPanel state={state} />
                <button type="button" className={raid.switch} onClick={() => go('post')}>
                  いつものデイリーの入力を試す
                </button>
              </>
            ) : nav === 'center' ? (
              <FreeRaidScore state={state} />
            ) : (
              <>
                <DailyInputTryout />
                <button type="button" className={raid.switch} onClick={() => go('daily')}>
                  レイドの画面へ戻る
                </button>
              </>
            )}
          </main>
          <BottomNav active={nav} onChange={go} mode="raid" />
        </div>
      </DataContext.Provider>
    </AuthContext.Provider>
  );
}

/** スマホの大きさの枠。中はこのページ自身 */
function Frames({ sizes }: { sizes: string }) {
  const url = new URL(window.location.href);
  url.searchParams.delete('frame');
  return (
    <div style={{ display: 'flex', gap: 16, padding: 8 }}>
      {sizes.split(',').map((size) => {
        const [w, h] = size.split('x').map(Number);
        return (
          <iframe
            key={size}
            title={size}
            src={url.href}
            style={{ width: w, height: h, border: 0, flex: 'none' }}
          />
        );
      })}
    </div>
  );
}

const frame = new URLSearchParams(window.location.search).get('frame');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        {frame ? (
          <Frames sizes={frame} />
        ) : (
          <ModeProvider>
            <Tryout />
          </ModeProvider>
        )}
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
