// 年末年始レイドのお試しページ（下見用のブランチだけに置く）。
// 本番のアプリの外枠（ヘッダー・タブ・各画面）をそのまま使い、レイドの状態だけを練習用に差し替える。
// ログインしていないので、Firestore の読み書きはルールで拒否される（レイド以外の画面は空になる）。
// ?daily=1 で、いつものデイリーの入力欄だけを見本の数字で試せる。
// ?frame=390x664 を付けると、その大きさのスマホの枠に入れて見せる（撮影用）。
// ?day=5 で、仲間と何日か戦った途中から始める（数字は架空。ステータスのタブの見本用）。
// ?m=腕立て,ディップス,懸垂,膝コロ,スクワット で自分の個人倍率を渡せる。
import { StrictMode, useCallback, useEffect, useState } from 'react';
import GachaReveal, { showOf, type GachaShow } from './features/raid/GachaReveal';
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
import FreeRaidScore from './features/raid/FreeRaidScore';
import RaidRecap from './features/raid/RaidRecap';
import { sampleRecapState } from './raid-recap-sample';
import raid from './features/raid/FreeRaid.module.css';
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidDateKeys,
  freeRaidStartAt,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
} from './lib/free-raid';
import {
  addPreviewPosts,
  previewInput,
  previewNow,
  runPreviewAction,
} from './lib/free-raid-preview';
import {
  RAID_ITEMS,
  RAID_ITEM_ERRORS,
  checkPull,
  checkUse,
  drawPrize,
  emptyRaidItems,
  ownedTitles,
  type RaidItemId,
  type RaidItemsData,
  type RaidPrize,
} from './lib/raid-items';
import { RaidItemRefused } from './lib/raid-items-engine';
import type { FreeRaidSlotId } from './lib/free-raid';
import { DEFAULT_TAG_CATALOG } from './lib/tag-catalog';
import type { FreeExerciseMap, UserData } from './lib/types';

const ME = 'me';
/** 版の切り替わりを確かめるための印 */
document.documentElement.dataset.build = '2';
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
// お試しでは、リキャストを初日の開始から効かせる
CONFIG.recastFrom = freeRaidStartAt().getTime();
// 姿ごとの超回復と反撃も同じ。反撃の演出は、開くたびに見られるようにする
CONFIG.stageFrom = freeRaidStartAt().getTime();
localStorage.removeItem('growrep_raid_counter_seen');
localStorage.removeItem('growrep_raid_coin_seen');
const params = new URLSearchParams(window.location.search);
// ?chain=30 などで、連鎖攻撃がつながる時間（分）を変えて試せる
const chainMinutes = Number(params.get('chain'));
if (chainMinutes >= 10 && chainMinutes <= 720) CONFIG.chainMinutes = chainMinutes;
const sampleDays = Math.min(10, Number(params.get('day')) || 0);
// ?power=1 なら、仲間ごとの倍率（架空）を入れる。無ければ本番と同じ全員1.0倍
if (params.get('power') === '1') {
  const row = (...v: number[]) =>
    Object.fromEntries(FREE_RAID_SLOTS.map((s, i) => [s.id, v[i]]));
  Object.assign(
    CONFIG.personal,
    sanitizeFreeRaidConfig({
      personal: {
        [ME]: mine.length === FREE_RAID_SLOTS.length ? row(...mine) : row(0.9, 1.1, 1, 1.2, 0.8),
        preview_a: row(1, 0.8, 1.1, 0.9, 1.2),
        preview_b: row(1.2, 1, 0.8, 1.1, 0.9),
      },
    }).personal,
  );
}

// ガチャとアイテムの見本。最初から少し持っていて、コインも多めにある（この画面の中だけ）
const EXTRA_COINS = params.has('coins') ? Number(params.get('coins')) || 0 : 12;
const ITEMS: RaidItemsData = {
  [ME]: {
    ...emptyRaidItems(),
    prizes: params.get('empty') === '1' ? [] : [...RAID_ITEMS.map((i) => i.id), 'title:mochi'],
  },
  preview_a: { ...emptyRaidItems(), prizes: ['title:sanganichi'], title: 'sanganichi' },
};
// ?prize=snack や ?prize=title:hinode で、必ずそれが出る（撮影用）
const forced = params.get('prize') as RaidPrize | null;

const build = () => {
  const state = buildFreeRaidState({
    ...previewInput(USERS, CONFIG),
    userId: ME,
    exercises: resolveFreeRaidExercises(EXERCISES, CONFIG),
    items: ITEMS,
  });
  state.coins.total += EXTRA_COINS;
  state.coins.earned += EXTRA_COINS;
  return state;
};

/** 見本: 8時間ごとに攻撃を足しながら、day 日目の夜まで進める */
if (sampleDays > 0) {
  USERS[ME].freeRaidLogins = freeRaidDateKeys().slice(0, sampleDays - 1);
  previewInput(USERS, CONFIG);
  const hits: [string, string, number][][] = [
    [['preview_a', 'pushup', 60]],
    [['preview_b', 'squat', 150], [ME, 'pushup', 40]],
    [['preview_a', 'pullup', 40], [ME, 'dips', 60], ['preview_b', 'kneeroll', 90]],
    [],
    [['preview_b', 'dips', 80]],
    [['preview_a', 'squat', 200], ['preview_b', 'pushup', 100]],
    [],
    [[ME, 'pullup', 45], ['preview_a', 'kneeroll', 120]],
  ];
  const steps = (sampleDays - 1) * 3 + 1;
  for (let i = 0; i <= steps; i++) {
    hits[i % hits.length].forEach(([uid, slot, n]) => addPreviewPosts(uid, slot, [n]));
    if (i < steps) runPreviewAction('sleep', EXERCISES);
  }
  // 最後に、リキャスト中の人がいる状態にする
  addPreviewPosts(ME, 'pushup', [80]);
  addPreviewPosts('preview_a', 'squat', [150]);
}

/**
 * ?second=kill で、あと少しで最初のボスが倒れるところから。
 * ?second=1 で、閉じている間に倒された後。half は第二形態が半分の手前、last は倒れる手前、over は逃げられた後。
 */
const second = params.get('second');
if (!params.get('form')) CONFIG.thirdFrom = Infinity;
if (second) {
  CONFIG.secondFrom = freeRaidStartAt().getTime();
  // ?keep=1 なら、演出を見た記録を消さない（2回目に開いたときの確認用）
  if (!params.get('keep')) localStorage.removeItem('growrep_raid_second_seen');
  if (!sampleDays) for (let i = 0; i < 18; i++) runPreviewAction('sleep', EXERCISES);
  USERS[ME].freeRaidLogins = freeRaidDateKeys();
  // 弱点、連鎖、反撃などで点が変わるので、少なめに何度も当てて近づける
  const hitTo = (left: number) => {
    for (let i = 0; i < 60; i++) {
      const gap = build().remaining - left;
      if (gap < 5) return;
      addPreviewPosts('preview_b', 'squat', [Math.ceil(gap / 1.6)]);
    }
  };
  hitTo(60);
  if (second !== 'kill') {
    addPreviewPosts('preview_a', 'pushup', [60]);
    const until = Date.now() + 5;
    while (Date.now() < until);
    if (second === 'half') hitTo(build().goal * 0.5 + 40);
    if (second === 'last') hitTo(40);
  }
}

/**
 * ?form=3kill で、第二形態を倒す手前から。3 は第三形態が出た直後に開いたところ、3half は半分の手前、
 * 3strike は反撃を受けた後。4kill / 4 / 4half / 4strike / 4last / done も同じ（4 は最終形態）。
 */
const formStep = params.get('form');
if (formStep) {
  CONFIG.secondFrom = freeRaidStartAt().getTime();
  CONFIG.thirdFrom = freeRaidStartAt().getTime();
  CONFIG.surgeFrom = freeRaidStartAt().getTime();
  CONFIG.finalSurgeFrom = freeRaidStartAt().getTime();
  if (!params.get('keep')) {
    Object.keys(localStorage)
      .filter((k) => /^growrep_raid_(form\d_|kill_bonus)/.test(k))
      .forEach((k) => localStorage.removeItem(k));
  }
  USERS[ME].freeRaidLogins = freeRaidDateKeys();
  const pause = () => {
    const until = Date.now() + 5;
    while (Date.now() < until);
  };
  const hitTo = (left: number) => {
    const { round } = build();
    for (let i = 0; i < 80; i++) {
      const s = build();
      const gap = s.remaining - left;
      if (gap < 5 || s.round !== round) return;
      addPreviewPosts('preview_b', 'squat', [Math.ceil(gap / 1.6)]);
      pause();
    }
  };
  const killTo = (round: number) => {
    while (build().round < round) {
      addPreviewPosts('preview_a', 'pushup', [120]);
      pause();
    }
  };
  /** 本番に近い日取り: 8時間ごとに少しずつ削り、12/31 の午後、1/1 の夜、1/2 の午後に倒していく */
  const KILL_STEPS: Record<number, number> = { 16: 2, 20: 3, 22: 4 };
  const walk = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      if (KILL_STEPS[i]) killTo(KILL_STEPS[i]);
      const s = build();
      hitTo(Math.max(s.goal * 0.12, s.remaining - (i > 15 ? 1100 : 640)));
      runPreviewAction('sleep', EXERCISES);
    }
  };
  const target = formStep === 'done' ? 4 : Number(formStep[0]);
  const how = formStep.slice(1);
  const stop = formStep === 'done' ? 27 : target === 3 ? 20 : 22;
  walk(0, stop);
  killTo(how === 'kill' ? target - 1 : target);
  const g = build().goal;
  if (how === 'kill') hitTo(60);
  if (how === 'half') hitTo(g * 0.5 + 40);
  if (how === 'strike') hitTo(g * 0.5 - 60);
  if (how === 'last') hitTo(40);
  // 4分の1を切って、超回復が始まったところ
  if (how === 'surge') hitTo(g * 0.24);
  if (formStep === 'done') {
    while (!build().cleared) {
      addPreviewPosts('preview_a', 'pushup', [300]);
      pause();
    }
  }
  // 途中の形態の演出は見た後にする（いま出ている形態の演出だけを流す）
  localStorage.setItem('growrep_raid_second_seen', '1');
  // ?miss=1 なら、第二形態が倒れてから一度も開いていない人として、途中の演出も流す
  if (target === 4 && !params.get('miss')) localStorage.setItem('growrep_raid_form3_seen', '1');
}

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
  // 本番は users に日付を残す。ここではこの画面の中だけで覚える
  const claimRaidLogin = useCallback(async (dateKey: string) => {
    const me = USERS[ME];
    const days = me.freeRaidLogins || [];
    if (days.includes(dateKey)) return false;
    me.freeRaidLogins = [...days, dateKey];
    setState(build());
    return true;
  }, []);
  const raidItems = {
    pull: async () => {
      const mine = ITEMS[ME];
      const refused = checkPull(mine, state.myItems.nextPull, state.coins.earned, Date.now());
      if (refused) throw new RaidItemRefused(refused);
      const prize = forced || drawPrize(ownedTitles(mine), Math.random);
      ITEMS[ME] = {
        ...mine,
        pulled: mine.pulled + 1,
        nextPull: mine.nextPull + 1,
        prizes: [...mine.prizes, prize],
      };
      setState(build());
      return prize;
    },
    spend: async (item: RaidItemId, slot: FreeRaidSlotId | null) => {
      const mine = ITEMS[ME];
      const refused = checkUse(ITEMS, ME, state.myItems.nextUse, item, slot, previewNow().getTime());
      if (refused) throw new Error(RAID_ITEM_ERRORS[refused]);
      ITEMS[ME] = {
        ...mine,
        nextUse: mine.nextUse + 1,
        uses: [...mine.uses, { item, slot, at: previewNow().getTime() }],
      };
      setState(build());
    },
    setTitle: async (title: string | null) => {
      ITEMS[ME] = { ...ITEMS[ME], title };
      setState(build());
    },
  };
  const data = {
    freeExercises: EXERCISES,
    setFreeExercises: () => {},
    usersMap: USERS,
    weeklyChallenge: null,
    weeklyConfig: null,
    loading: false,
    reloadExercises: noop,
    dailyMission: {
      dateKey: state.dateKey,
      // ?cleared=1 なら、今日の攻撃を済ませた人の開き方（レイドの画面へ自動で移らない）
      cleared: params.get('cleared') === '1',
      freeRaid: state,
    },
    dailyLoading: false,
    reloadDailyMission,
    claimRaidLogin,
    raidItems,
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

/** ?recap=1 で、作り物の記録の振り返りを開く。閉じると「記録」のタブの入口が見られる */
function RecapTryout() {
  const [state] = useState(() => sampleRecapState());
  const [open, setOpen] = useState(true);
  return (
    <AuthContext.Provider value={{ user: { uid: 'ringo' } } as unknown as AuthCtx}>
      <DataContext.Provider
        value={{ freeExercises: EXERCISES, usersMap: USERS } as unknown as DataCtx}
      >
        <div className="app-shell" style={{ padding: 16 }}>
          {!open && <FreeRaidScore state={state} />}
        </div>
        {open && <RaidRecap state={state} onClose={() => setOpen(false)} />}
      </DataContext.Provider>
    </AuthContext.Provider>
  );
}

const SHOWS: [string, GachaShow][] = [
  ['N プロテイン', showOf('protein')],
  ['N 水分補給', showOf('water')],
  ['R ストレッチ', showOf('massage')],
  ['R 早寝', showOf('sleep')],
  ['R 称号', showOf('title:mochi')],
  ['SR クレアチン', showOf('creatine')],
  ['SR 差し入れ', showOf('snack')],
  ['SSR チートデイ', showOf('cheatday')],
  ['SSR 金の称号', showOf('title:hinode')],
];

/** ?gacha=1 で、ランクごとの演出を1つずつ見る */
function GachaTryout() {
  const [show, setShow] = useState<GachaShow | null>(null);
  const close = useCallback(() => setShow(null), []);
  // ?prize=cheatday なら、開いてすぐその演出を出す（撮影用）
  useEffect(() => {
    if (forced) setShow(showOf(forced));
  }, []);
  return (
    <div style={{ padding: '24px 16px', display: 'grid', gap: 10 }}>
      <h2 style={{ fontSize: 20 }}>ガチャの演出の見本</h2>
      <p style={{ fontSize: 13, color: 'var(--text-2)' }}>
        押すと、その景品が出たときの演出が見られます。コインは減りません。
      </p>
      {SHOWS.map(([label, s]) => (
        <button
          key={label}
          type="button"
          onClick={() => setShow(s)}
          style={{
            minHeight: 46,
            borderRadius: 14,
            border: '1.5px solid var(--border-strong)',
            background: 'var(--surface)',
            color: 'var(--text)',
            fontSize: 15,
            fontWeight: 800,
          }}
        >
          {label}
        </button>
      ))}
      {show && <GachaReveal show={show} left={3} onClose={close} />}
    </div>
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

// ?slow=8 なら、演出を8倍ゆっくり動かす（撮影用）
const slow = Number(query.get('slow'));
if (slow > 1) {
  const later = window.setTimeout.bind(window);
  window.setTimeout = ((fn: () => void, ms = 0) => later(fn, ms * slow)) as typeof window.setTimeout;
  window.setInterval(() => {
    document.getAnimations().forEach((a) => {
      if (a.playbackRate === 1) a.playbackRate = 1 / slow;
    });
  }, 16);
}

// ?old=dropset なら、前の版の控えだけが残っている端末として開く
const old = query.get('old');
if (old) {
  localStorage.setItem('growrep_mode', old);
  localStorage.removeItem('growrep_last_mode');
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        {frame ? (
          <Frames sizes={frame} />
        ) : query.get('recap') ? (
          <RecapTryout />
        ) : query.get('gacha') ? (
          <div className="app-shell">
            <GachaTryout />
          </div>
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
