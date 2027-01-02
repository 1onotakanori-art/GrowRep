// node --test で実行（npm test）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChallengeSections } from './weekly-analytics.js';

const exByKey = new Map([
  ['a', { key: 'a', name: '種目A' }],
  ['b', { key: 'b', name: '種目B' }],
]);
const nameOf = (uid) => uid;
const DAY = 24 * 60 * 60 * 1000;

/** 日曜の日付 → その日 17:00 JST の週開始（ISO） */
const weekStart = (sunday) => new Date(Date.parse(`${sunday}T08:00:00Z`)).toISOString();
const weekEnd = (sunday) => new Date(Date.parse(`${sunday}T08:00:00Z`) + 7 * DAY).toISOString();
const champ = (id, sunday) => ({
  id,
  weekStart: weekStart(sunday),
  weekEnd: weekEnd(sunday),
  exerciseTop5: { a: [], b: [] },
});
const post = (uid, iso, exerciseKey, value) => ({ uid, exerciseKey, value, timestamp: iso });

function ds({ exportedAt, champions = [], posts = [], weeklyOverrides = {} }) {
  return {
    meta: { exportedAt },
    posts,
    users: [],
    exercises: [...exByKey.values()],
    weeklyChampions: champions,
    // 月間ダービーは history（＋ライブ）から週を集める。実データと同じく champion と同じ週を入れておく
    weeklyHistory: champions.map((c) => ({ id: c.id, weekStart: c.weekStart, weekEnd: c.weekEnd, exercises: Object.keys(c.exerciseTop5) })),
    weeklyChallenge: null,
    weeklyOverrides,
  };
}

test('直近に終わった週が休止週なら paused（前の週を先週として出さない）', () => {
  // 8/9(日)17時〜の週が休止。8/16(日)の週報
  const out = buildChallengeSections(
    ds({ exportedAt: '2026-08-16T07:45:00Z', champions: [champ('2026_W31', '2026-08-02')] }),
    exByKey,
    nameOf
  );
  assert.equal(out.weeklyChallenge.paused, true);
  assert.equal(out.weeklyChallenge.period.label, '8/10(月)〜8/14(金)');
  assert.deepEqual(out.weeklyChallenge.standings, []);
});

test('休止週でなければ paused: false で通常の集計', () => {
  const out = buildChallengeSections(
    ds({
      exportedAt: '2026-11-01T07:45:00Z',
      champions: [champ('2026_W43', '2026-10-25')],
      posts: [post('u1', '2026-10-27T03:00:00Z', 'a', 10), post('u2', '2026-10-27T03:00:00Z', 'a', 5)],
    }),
    exByKey,
    nameOf
  );
  assert.equal(out.weeklyChallenge.paused, false);
  assert.equal(out.weeklyChallenge.champion.userName, 'u1');
  assert.equal(out.weeklyChallenge.overrideLabel, null);
});

test('特別イベント週のラベルは週ごとの上書き設定から引く', () => {
  const out = buildChallengeSections(
    ds({
      exportedAt: '2026-11-01T07:45:00Z',
      champions: [champ('2026_W43', '2026-10-25')],
      posts: [post('u1', '2026-10-27T03:00:00Z', 'a', 10)],
      weeklyOverrides: {
        'weekly_override_2026-10-26': { exercises: ['a', 'b'], label: 'ハロウィン杯', invalidated: false },
      },
    }),
    exByKey,
    nameOf
  );
  assert.equal(out.weeklyChallenge.overrideLabel, 'ハロウィン杯');
});

test('月間ダービーは最終週の金曜が終わったら確定（最終日の日曜の週報で戴冠できる）', () => {
  const champions = [
    champ('2026_W40', '2026-10-04'),
    champ('2026_W41', '2026-10-11'),
    champ('2026_W42', '2026-10-18'),
    champ('2026_W43', '2026-10-25'),
  ];
  const posts = [post('u1', '2026-10-27T03:00:00Z', 'a', 10)];
  // 10月ダービーの最終日 11/1(日) の週報
  const last = buildChallengeSections(ds({ exportedAt: '2026-11-01T07:45:00Z', champions, posts }), exByKey, nameOf);
  assert.equal(last.monthlyDerby.month, 10);
  assert.equal(last.monthlyDerby.monthOver, true);
  assert.equal(last.monthlyDerby.champion.userName, 'u1');
  // 1週前（10/25）の週報ではまだ暫定
  const prev = buildChallengeSections(
    ds({ exportedAt: '2026-10-25T07:45:00Z', champions: champions.slice(0, 3), posts }),
    exByKey,
    nameOf
  );
  assert.equal(prev.monthlyDerby.monthOver, false);
  assert.equal(prev.monthlyDerby.champion, null);
});

// ---- 来週の確定カード（運営が決めた週を優先する） -------------------------------
import { pickNextWeekOverride } from './weekly-analytics.js';

const nextWeekDs = ({ weeklyOverride = null, weeklyOverrides = {} }) => ({
  // 今週 = 12/13(日)17時〜。来週 = 12/20(日)17時〜（月曜キー 2026-12-21）
  weeklyChallenge: { weekStart: weekStart('2026-12-13'), exercises: ['a'] },
  weeklyOverride,
  weeklyOverrides,
});

test('来週の確定カードは、運営が決めた週ごとの上書き設定を自動選出より優先する', () => {
  const ov = pickNextWeekOverride(
    nextWeekDs({
      weeklyOverride: { exercises: ['b'], targetWeekStart: weekStart('2026-12-20'), generatedBy: 'select-weekly.js' },
      weeklyOverrides: {
        'weekly_override_2026-12-21': { exercises: ['a', 'b'], label: '特別ウィーク', source: 'admin' },
      },
    }),
  );
  assert.deepEqual(ov.exercises, ['a', 'b']);
  assert.equal(ov.label, '特別ウィーク');
});

test('週ごとの設定が無ければ、来週を狙った自動選出を使う', () => {
  const ov = pickNextWeekOverride(
    nextWeekDs({ weeklyOverride: { exercises: ['b'], targetWeekStart: weekStart('2026-12-20') } }),
  );
  assert.deepEqual(ov.exercises, ['b']);
});

test('先週ぶんの自動選出が残っていても、来週の確定カードにしない', () => {
  const ov = pickNextWeekOverride(
    nextWeekDs({ weeklyOverride: { exercises: ['b'], targetWeekStart: weekStart('2026-12-13') } }),
  );
  assert.equal(ov, null);
});

test('無効化された週ごとの設定は使わない', () => {
  const ov = pickNextWeekOverride(
    nextWeekDs({
      weeklyOverrides: { 'weekly_override_2026-12-21': { exercises: ['a'], invalidated: true } },
    }),
  );
  assert.equal(ov, null);
});

// ---- 年末年始の休止（12/28 の週と 1/4 の週） -----------------------------------
import { isPausedWeekStart } from './weekly-analytics.js';

test('1/4 の週は休止で、1/11 の週から再開する', () => {
  assert.equal(isPausedWeekStart(Date.parse(weekStart('2026-12-27'))), true);
  assert.equal(isPausedWeekStart(Date.parse(weekStart('2027-01-03'))), true);
  assert.equal(isPausedWeekStart(Date.parse(weekStart('2027-01-10'))), false);
});

test('1/10 の週報は、1/4 の週を休止として告知する', () => {
  const out = buildChallengeSections(
    ds({ exportedAt: '2027-01-10T07:45:00Z', champions: [champ('2026_W51', '2026-12-20')] }),
    exByKey,
    nameOf
  );
  assert.equal(out.weeklyChallenge.paused, true);
  assert.equal(out.weeklyChallenge.period.label, '1/4(月)〜1/8(金)');
});

test('来週が休止週なら、上書き設定が残っていても確定カードを出さない', () => {
  const at = (sunday) => ({
    weeklyChallenge: { weekStart: weekStart(sunday), exercises: [] },
    weeklyOverride: {
      exercises: ['a'],
      targetWeekStart: new Date(Date.parse(weekStart(sunday)) + 7 * DAY).toISOString(),
    },
    weeklyOverrides: {},
  });
  assert.equal(pickNextWeekOverride(at('2026-12-27')), null);
  assert.deepEqual(pickNextWeekOverride(at('2027-01-03')).exercises, ['a']);
});
