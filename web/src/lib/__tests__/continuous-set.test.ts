import { describe, it, expect } from 'vitest';
// 旧版と週報のミラーを文字列のまま読み、同じ入力で同じ結果になるか確かめる
import legacyApp from '../../../../app.js?raw';
import analyticsSet from '../../../../analytics/continuous-set.js?raw';
import {
  CONTINUOUS_SINCE_MS,
  adoptContinuousSets,
  continuousKeysOf,
  continuousLabels,
  formatSetTime,
  groupSetPosts,
  type SetItem,
} from '../continuous-set';
import {
  computeWeeklyScores,
  computeWeeklyScoresDetailed,
  rankUsers,
  sumAdoptedScores,
  type PostInput,
} from '../scoring';
import { simulateWeeklyRecords } from '../weekly-simulator';
import { buildFeedCards } from '../feed-groups';
import type { LoadedPost } from '../posts';
import type { FreeExerciseMap, WeeklyConfig } from '../types';

const ex = (name: string, tags: string[] = [], barbarian = false) => ({
  name,
  rule: '',
  icon: 'fa-dumbbell',
  tags,
  barbarian,
});
const T = '連続種目';
const EX: FreeExerciseMap = {
  s: ex('4min連続(スクワット)', [T, '脚']),
  p: ex('4min連続(懸垂)', [T]),
  h: ex('4min連続(ハンギングレッグレイズ)', [T]),
  u: ex('4min連続(腕立て)', [T]),
  n: ex('プッシュアップ', ['胸']),
  b: ex('懸垂バリアン', [T], true),
};
const FOUR = ['s', 'p', 'h', 'u'];
const weekStart = new Date(CONTINUOUS_SINCE_MS); // 2026-12-20(日) 17:00 JST
const weekEnd = new Date(CONTINUOUS_SINCE_MS + 7 * 86400000);
const config = { enableStreak: false } as WeeklyConfig;
/** 12/21(月)〜 の JST 時刻 */
const jst = (day: number, h: number, m = 0, s = 0) =>
  new Date(Date.UTC(2026, 11, day, h - 9, m, s));

/** 通しの1周。live は種目が終わるたび（1:00, 2:10, 3:20, 4:30）に入力した場合 */
function round(
  userId: string,
  start: Date,
  values: number[],
  opts: { live?: boolean; setId?: string; keys?: string[] } = {},
): PostInput[] {
  const keys = opts.keys || FOUR;
  return values.map((value, i) => ({
    userId,
    exerciseType: keys[i],
    value,
    setId: opts.setId,
    timestamp: new Date(
      start.getTime() + (opts.setId ? 0 : opts.live ? 60 + 70 * i : 270 + 15 * i) * 1000,
    ),
  }));
}
const score = (posts: PostInput[], exerciseKeys = FOUR, exercises = EX) =>
  computeWeeklyScoresDetailed(posts, exercises, {}, {
    weekStart,
    weekEnd,
    exerciseKeys,
    weeklyConfig: config,
  });

describe('continuousKeysOf', () => {
  it('タグの種目が2つ以上ある週だけ、その種目を返す', () => {
    expect(continuousKeysOf(['n', 's', 'p'], EX, weekStart)).toEqual(['s', 'p']);
    expect(continuousKeysOf(['n', 's'], EX, weekStart)).toEqual([]);
    expect(continuousKeysOf(['n'], EX, weekStart)).toEqual([]);
  });
  it('前の週より前はタグがあっても従来の集計', () => {
    const before = new Date(CONTINUOUS_SINCE_MS - 7 * 86400000);
    expect(continuousKeysOf(FOUR, EX, before)).toEqual([]);
    expect(continuousKeysOf(FOUR, EX, null)).toEqual([]);
  });
  it('確定済みの週は保存した対象に従う', () => {
    expect(continuousKeysOf(['s', 'p', 'n'], EX, weekStart, [])).toEqual([]);
    expect(continuousKeysOf(['s', 'n'], { ...EX, s: ex('x') }, weekStart, ['s'])).toEqual(['s']);
  });
});

describe('groupSetPosts', () => {
  const items = (posts: PostInput[]): SetItem[] =>
    posts.map((p) => ({ ...p, at: p.timestamp!.getTime() }));
  const sizes = (posts: PostInput[]) =>
    groupSetPosts(items(posts), FOUR).map((g) => g.items.length);

  it('種目が終わるたびに入力しても1セットになる', () => {
    expect(sizes(round('a', jst(21, 7), [40, 10, 10, 30], { live: true }))).toEqual([4]);
  });
  it('続けて2周やっても混ざらない', () => {
    const two = [
      ...round('a', jst(21, 7), [40, 10, 10, 30], { live: true }),
      ...round('a', jst(21, 7, 4, 40), [38, 9, 9, 28], { live: true }),
    ];
    expect(sizes(two)).toEqual([4, 4]);
  });
  it('最初の投稿から10分を過ぎたら別のセット。人ごとに分ける', () => {
    const posts: PostInput[] = [
      { userId: 'a', exerciseType: 's', value: 40, timestamp: jst(21, 7, 0) },
      { userId: 'b', exerciseType: 'p', value: 9, timestamp: jst(21, 7, 1) },
      { userId: 'a', exerciseType: 'p', value: 10, timestamp: jst(21, 7, 10) },
      { userId: 'a', exerciseType: 'h', value: 10, timestamp: jst(21, 7, 10, 1) },
    ];
    expect(sizes(posts)).toEqual([2, 1, 1]);
  });
  it('setId があれば時刻に関係なくそれでまとめ、個別投稿とは混ぜない', () => {
    const posts = [
      ...round('a', jst(21, 7), [40, 10], { setId: 'x' }),
      ...round('a', jst(21, 7), [41, 11], { setId: 'y' }),
      { userId: 'a', exerciseType: 'h', value: 9, timestamp: jst(21, 7) },
      { userId: 'b', exerciseType: 'h', value: 9, timestamp: jst(21, 7), setId: 'x' },
    ];
    expect(sizes(posts).sort()).toEqual([1, 1, 2, 2]);
  });
});

describe('週間の得点（連続種目の週）', () => {
  // u の最高は別の周で出している。従来なら 84+70+60 = 214 になるところ
  const posts = [
    ...round('a', jst(22, 7), [42, 14, 12, 35], { setId: 'a1' }),
    ...round('a', jst(21, 21), [40, 10, 10, 45], { setId: 'a2' }),
    ...round('x', jst(21, 8), [50, 20, 20, 50]),
  ];

  it('週の合計がいちばん高い1周を採用し、種目ごとのベストは混ぜない', () => {
    const { records, continuousKeys } = score(posts);
    expect(continuousKeys).toEqual(FOUR);
    expect(records.a.totalScore).toBeCloseTo(200);
    expect(records.a.exercises).toEqual({ s: 42, p: 14, h: 12, u: 35 });
    expect(records.a.sets!.map((s) => [Math.round(s.score), s.adopted])).toEqual([
      [180, false],
      [200, true],
    ]);
    expect(records.x.totalScore).toBeCloseTo(300);
    expect(rankUsers(records).map((r) => r.userId)).toEqual(['x', 'a']);
  });

  it('タグが無ければ従来どおり種目ごとのベスト', () => {
    const plain = Object.fromEntries(
      Object.entries(EX).map(([k, e]) => [k, { ...e, tags: [] }]),
    );
    const r = computeWeeklyScores(posts, plain, {}, {
      weekStart,
      weekEnd,
      exerciseKeys: FOUR,
      weeklyConfig: config,
    });
    expect(r.a.totalScore).toBeCloseTo(214);
    expect(r.a.sets).toBeUndefined();
  });

  it('採用されなかった周の記録は、だれの得点にも影響しない', () => {
    const adopted = [
      ...round('a', jst(21, 8), [40, 10, 10, 10], { setId: '2' }),
      ...round('x', jst(21, 9), [40, 8, 10, 10], { setId: '3' }),
    ];
    // スクワットだけ全力の周。ほかが低いので採用されない
    const extra = round('a', jst(21, 7), [60, 1, 1, 1], { setId: '1' });
    const { records } = score([...extra, ...adopted]);
    const without = score(adopted).records;
    expect(records.a.sets!.map((s) => s.adopted)).toEqual([false, true]);
    expect(records.a.scores.s).toBeCloseTo(100);
    expect(records.x.scores.s).toBeCloseTo(100);
    expect(records.a.totalScore).toBeCloseTo(without.a.totalScore);
    expect(records.x.totalScore).toBeCloseTo(without.x.totalScore);
  });

  it('基準が下がって別の周のほうが高くなったら、採用を選び直す', () => {
    // 仮の基準は x の採用されない周のスクワット100。これが外れると a は1周目が上になる
    const keys = ['s', 'p', 'h'];
    const { records } = score(
      [
        ...round('x', jst(21, 7), [100, 1, 1], { setId: 'x1', keys }),
        ...round('x', jst(21, 8), [50, 20, 20], { setId: 'x2', keys }),
        ...round('a', jst(21, 7), [50, 10, 10], { setId: 'a1', keys }),
        ...round('a', jst(21, 8), [30, 12, 12], { setId: 'a2', keys }),
      ],
      keys,
    );
    expect(records.a.sets!.map((s) => [Math.round(s.score), s.adopted])).toEqual([
      [200, true],
      [180, false],
    ]);
    expect(records.a.totalScore).toBeCloseTo(200);
    expect(records.x.totalScore).toBeCloseTo(300);
  });

  it('基準を超える記録は100%で数えるので、採用されない周が採用より高く出ない', () => {
    const keys = ['s', 'p', 'h'];
    const { records } = score(
      [
        ...round('a', jst(21, 7), [40, 10, 10], { setId: '1', keys }),
        ...round('a', jst(21, 8), [80, 9, 4], { setId: '2', keys }),
      ],
      keys,
    );
    expect(records.a.sets!.map((s) => [Math.round(s.score), s.adopted])).toEqual([
      [300, true],
      [230, false],
    ]);
  });

  it('足りない種目は0点。1種目だけの人もランキングには残る', () => {
    const { records } = score([
      ...round('x', jst(21, 8), [50, 20, 20, 50]),
      ...round('y', jst(21, 9), [50, 20, 20], { setId: 'y' }),
      ...round('z', jst(21, 9), [50], { setId: 'z' }),
    ]);
    expect(records.y.totalScore).toBeCloseTo(200);
    expect(records.y.exercises.u).toBeUndefined();
    expect(records.z.totalScore).toBe(0);
    expect(records.z.exercises.s).toBe(50);
  });

  it('合計が同点なら%の和が大きい周、それも同じなら先の周', () => {
    const { records } = score([
      ...round('a', jst(21, 7), [10], { setId: '1' }),
      ...round('a', jst(21, 8), [20, 10], { setId: '2' }),
      ...round('a', jst(21, 9), [20, 10], { setId: '3' }),
    ]);
    expect(records.a.sets!.map((s) => s.adopted)).toEqual([false, true, false]);
  });

  it('通常1＋連続2: 通常は週ベスト、連続2種は同じ1周から取る', () => {
    const keys = ['n', 's', 'p'];
    const { records } = score(
      [
        { userId: 'a', exerciseType: 'n', value: 20, timestamp: jst(21, 7) },
        { userId: 'a', exerciseType: 'n', value: 50, timestamp: jst(23, 7) },
        ...round('a', jst(21, 7), [50, 5], { setId: '1' }),
        ...round('a', jst(22, 7), [40, 20], { setId: '2' }),
      ],
      keys,
    );
    expect(records.a.exercises).toEqual({ n: 50, s: 40, p: 20 });
    // 1周目のスクワット50は採用されないので、基準は40（100%）
    expect(records.a.totalScore).toBeCloseTo(300);
  });

  it('タイムアタックの連続種目は短いほど高得点', () => {
    const { records } = score(
      [
        ...round('a', jst(21, 7), [50, 60], { setId: '1', keys: ['s', 'b'] }),
        ...round('x', jst(21, 7), [50, 30], { setId: '2', keys: ['s', 'b'] }),
      ],
      ['s', 'b'],
    );
    expect(records.a.scores.b).toBeCloseTo(50);
    expect(records.x.totalScore).toBeCloseTo(200);
  });

  it('シミュレーターは書き換えなしなら本番と同じ点', () => {
    const { records } = score(posts);
    const sim = simulateWeeklyRecords(records, FOUR, EX, {});
    expect(sim.a.totalScore).toBeCloseTo(records.a.totalScore);
    expect(sim.x.totalScore).toBeCloseTo(records.x.totalScore);
  });
});

describe('表示', () => {
  it('共通の名前を見出しにして、かっこの中を短い名前にする', () => {
    expect(continuousLabels(['s', 'p'], EX)).toEqual({
      title: '4min連続',
      short: { s: 'スクワット', p: '懸垂' },
    });
    expect(continuousLabels(['s', 'n'], EX)).toEqual({
      title: '連続種目',
      short: { s: '4min連続(スクワット)', n: 'プッシュアップ' },
    });
  });
  it('時刻は JST', () => {
    expect(formatSetTime(jst(22, 7, 5).getTime())).toBe('火 7:05');
  });
});

describe('buildFeedCards', () => {
  const week = { keys: FOUR, startMs: weekStart.getTime(), endMs: weekEnd.getTime() };
  let n = 0;
  const lp = (exerciseType: string, at: Date, extra: Partial<LoadedPost> = {}): LoadedPost => ({
    id: `p${n++}`,
    userId: 'a',
    userName: 'A',
    exerciseType,
    value: 10,
    kind: 'free',
    timestamp: { toMillis: () => at.getTime() } as LoadedPost['timestamp'],
    ...extra,
  });

  it('1周を1枚にまとめ、週の種目順に並べる。ほかの投稿は1件ずつ', () => {
    const posts = [
      lp('n', jst(22, 9)),
      lp('u', jst(22, 7), { setId: 'x', setSize: 4 }),
      lp('s', jst(22, 7), { setId: 'x', setSize: 4 }),
      lp('h', jst(22, 7), { setId: 'x', setSize: 4 }),
      lp('n', jst(21, 9), { kind: 'dropset' }),
      lp('p', jst(21, 7, 2)),
      lp('s', jst(21, 7, 1)),
    ];
    const cards = buildFeedCards(posts, week);
    expect(cards.map((c) => c.posts.map((p) => p.exerciseType).join(''))).toEqual([
      'n',
      'shu',
      'n',
      'sp',
    ]);
    expect(cards.map((c) => [c.isSet, c.size])).toEqual([
      [false, 1],
      [true, 4],
      [false, 1],
      [true, 4],
    ]);
  });
  it('連続種目の週でなければ、setId の無い投稿はまとめない', () => {
    const posts = [lp('p', jst(21, 7, 2)), lp('s', jst(21, 7, 1))];
    expect(buildFeedCards(posts, null)).toHaveLength(2);
  });
  it('続きがあるとき、切れ目で途中になった最後の1周は出さない', () => {
    const posts = [lp('n', jst(22, 9)), lp('u', jst(22, 7), { setId: 'x', setSize: 4 })];
    expect(buildFeedCards(posts, week, true)).toHaveLength(1);
    expect(buildFeedCards(posts, week, false)).toHaveLength(2);
  });
});

describe('採用と基準の決め直し', () => {
  it('どんな組み合わせでも、最後の基準で各自のいちばん高い周が採用されている', () => {
    let seed = 11;
    const rand = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * max);
    };
    for (let t = 0; t < 300; t++) {
      const keys = t % 2 ? FOUR : FOUR.slice(0, 3);
      const posts = Array.from({ length: 12 }, (_, i) =>
        round(`u${rand(4)}`, jst(21 + rand(5), 7), keys.map(() => 5 + rand(40)), {
          setId: `s${i}`,
          keys,
        }),
      ).flat();
      const { records } = score(posts, keys);
      Object.values(records).forEach((r) => {
        const used = r.sets!.find((s) => s.adopted)!;
        expect(used.score).toBeCloseTo(r.totalScore);
        r.sets!.forEach((s) => expect(s.score).toBeLessThanOrEqual(used.score + 1e-6));
      });
      keys.forEach((k) => {
        const pcts = Object.values(records).map((r) => r.scores[k]);
        expect(Math.max(...pcts)).toBeCloseTo(100);
      });
    }
  });
});

describe('旧版 app.js・週報のミラーと一致する', () => {
  type Mirror = {
    continuousKeysOf: (
      keys: string[],
      tagsOf: (k: string) => string[] | undefined,
      weekStartMs: number,
      saved?: string[],
    ) => string[];
    adoptContinuousSets: typeof adoptContinuousSets;
  };
  const load = (code: string): Mirror =>
    new Function(`${code}\nreturn { continuousKeysOf, adoptContinuousSets };`)() as Mirror;
  const legacyCode = legacyApp
    .split('// ===== continuous-set:start =====')[1]
    .split('// ===== continuous-set:end =====')[0];
  const mirrors: [string, Mirror][] = [
    ['app.js', load(legacyCode)],
    ['analytics', load(analyticsSet.replace(/^export .*$/m, ''))],
  ];

  // 決まった種から作る擬似乱数（毎回同じ入力になる）
  let seed = 7;
  const rand = (max: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % max;
  };
  const keys = ['n', ...FOUR, 'b'];

  it.each(mirrors)('%s', (_name, m) => {
    for (let t = 0; t < 200; t++) {
      const posts: SetItem[] = Array.from({ length: 30 }, () => ({
        userId: `u${rand(3)}`,
        exerciseType: keys[rand(keys.length)],
        value: rand(60),
        at: CONTINUOUS_SINCE_MS + rand(90) * 60000,
        setId: rand(3) === 0 ? `s${rand(4)}` : null,
      }));
      const build = () => {
        const recs: Record<string, { exercises: Record<string, number>; sets?: unknown }> = {};
        posts.forEach((p) => {
          if (p.value <= 0) return;
          const r = (recs[p.userId] ||= { exercises: {} });
          const cur = r.exercises[p.exerciseType];
          const better = p.exerciseType === 'b' ? p.value < cur : p.value > cur;
          if (cur === undefined || better) r.exercises[p.exerciseType] = p.value;
        });
        return recs;
      };
      const isB = (k: string) => k === 'b';
      const ck = continuousKeysOf(keys, EX, weekStart);
      expect(m.continuousKeysOf(keys, (k) => EX[k]?.tags, weekStart.getTime())).toEqual(ck);
      const a = build() as Parameters<typeof adoptContinuousSets>[0];
      const b = build() as Parameters<typeof adoptContinuousSets>[0];
      adoptContinuousSets(a, posts, keys, ck, isB, sumAdoptedScores);
      m.adoptContinuousSets(b, posts, keys, ck, isB, sumAdoptedScores);
      expect(b).toEqual(a);
    }
  });
});
