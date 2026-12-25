// 年末年始レイドのお試しページ（下見用のブランチだけに置く）。
// 本番のアプリの外枠（ヘッダー・タブ・各画面）をそのまま使い、レイドの状態だけを練習用に差し替える。
// ログインしていないので、Firestore の読み書きはルールで拒否される（レイド以外の画面は空になる）。
// ?daily=1 で、いつものデイリーの入力欄だけを見本の数字で試せる。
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
import { DropsetProvider } from './context/DropsetContext';
import { SpecialEventProvider } from './context/SpecialEventContext';
import { ShellInner } from './shell/AppShell';
import MultiSetInput from './features/daily/MultiSetInput';
import raid from './features/raid/FreeRaid.module.css';
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
} from './lib/free-raid';
import { previewInput } from './lib/free-raid-preview';
import { DEFAULT_TAG_CATALOG } from './lib/tag-catalog';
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

const noop = async () => {};

function Tryout() {
  const [state, setState] = useState(build);
  const reloadDailyMission = useCallback(async () => setState(build()), []);
  const data = {
    freeExercises: EXERCISES,
    setFreeExercises: () => {},
    usersMap: USERS,
    weeklyChallenge: null,
    weeklyConfig: null,
    loading: false,
    reloadExercises: noop,
    dailyMission: { dateKey: state.dateKey, cleared: false, freeRaid: state },
    dailyLoading: false,
    reloadDailyMission,
    tagCatalog: DEFAULT_TAG_CATALOG,
    addTagsToCatalog: noop,
  } as unknown as DataCtx;
  return (
    <AuthContext.Provider
      value={{ user: { uid: ME }, userData: { userName: 'あなた' } } as unknown as AuthCtx}
    >
      <ModeProvider>
        <DataContext.Provider value={data}>
          <DropsetProvider>
            <SpecialEventProvider>
              <ShellInner />
            </SpecialEventProvider>
          </DropsetProvider>
        </DataContext.Provider>
      </ModeProvider>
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

const query = new URLSearchParams(window.location.search);
const frame = query.get('frame');
// ?theme=light / dark で配色を決めて開ける（マイページの「テーマ」と同じ設定）
const theme = query.get('theme');
if (theme === 'light' || theme === 'dark') localStorage.setItem('growrep_theme', theme);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        {frame ? (
          <Frames sizes={frame} />
        ) : query.get('daily') ? (
          <div className="app-shell" style={{ padding: 16 }}>
            <DailyInputTryout />
          </div>
        ) : (
          <Tryout />
        )}
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
