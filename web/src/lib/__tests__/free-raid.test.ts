import { describe, it, expect } from 'vitest';
import legacyApp from '../../../../app.js?raw';
import {
  FREE_RAID_END_DATE_KEY,
  FREE_RAID_SLOTS,
  FREE_RAID_START_DATE_KEY,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  formatPoints,
  formatRate,
  freeRaidDateKeys,
  isFreeRaidDay,
  pointsPerRep,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
  type FreeRaidConfig,
  type FreeRaidPost,
} from '../free-raid';
import type { FreeExerciseMap } from '../types';

const ex = (name: string, barbarian = false) => ({
  name,
  rule: '',
  icon: '',
  tags: [],
  barbarian,
});
const EXERCISES: FreeExerciseMap = {
  p: ex('プッシュアップ（レイド）'),
  p2: ex('プッシュアップ'),
  px: ex('ダイヤモンドプッシュアップ'),
  d: ex('ディップス(レイド)'),
  c: ex('懸垂(レイド)'),
  k: ex('膝コロ'),
  s: ex('スクワット(レイド)'),
};
const CONFIG: FreeRaidConfig = {
  ...defaultFreeRaidConfig(),
  goal: 100,
  personal: { me: { pushup: 0.8, dips: 1.2 } },
};
const KEYS = resolveFreeRaidExercises(EXERCISES, CONFIG);
const jst = (s: string) => new Date(`${s}+09:00`);
const post = (
  userId: string,
  exerciseType: string,
  value: number,
  at: string,
): FreeRaidPost => ({ userId, exerciseType, value, date: jst(at) });
const build = (posts: FreeRaidPost[], dateKey = '2026-12-27') =>
  buildFreeRaidState({
    dateKey,
    userId: 'me',
    config: CONFIG,
    exercises: KEYS,
    posts,
    usersMap: {
      me: { userName: '自分' },
      other: { userName: 'ほか', lastActiveDateKey: '2026-12-01' },
      today: { email: 'secret@example.com', lastActiveDateKey: '2026-12-27' },
    },
  });

describe('期間', () => {
  it('12/26〜1/3 の9日間', () => {
    const keys = freeRaidDateKeys();
    expect(keys).toHaveLength(9);
    expect([keys[0], keys[8]]).toEqual(['2026-12-26', '2027-01-03']);
    expect(isFreeRaidDay('2026-12-25')).toBe(false);
    expect(isFreeRaidDay('2026-12-26')).toBe(true);
    expect(isFreeRaidDay('2027-01-03')).toBe(true);
    expect(isFreeRaidDay('2027-01-04')).toBe(false);
  });

  it('旧版 app.js の案内と期間が一致する', () => {
    expect(legacyApp).toContain(
      `const FREE_RAID_START_DATE_KEY = '${FREE_RAID_START_DATE_KEY}'`,
    );
    expect(legacyApp).toContain(
      `const FREE_RAID_END_DATE_KEY = '${FREE_RAID_END_DATE_KEY}'`,
    );
  });
});

describe('種目の引き当て', () => {
  it('完全一致だけを使い、レイド用を優先する（かっこの全角半角は区別しない）', () => {
    expect(KEYS).toEqual({ pushup: 'p', dips: 'd', pullup: 'c', kneeroll: 'k', squat: 's' });
  });
  it('指定した種目を優先し、無い種目の指定は無視する。タイムアタックは使わない', () => {
    const r = resolveFreeRaidExercises(
      { p2: ex('プッシュアップ'), px: ex('ダイヤモンド'), k: ex('膝コロ', true) },
      { ...CONFIG, exercises: { pushup: 'px', dips: 'gone' } },
    );
    expect(r).toEqual({ pushup: 'px' });
  });
});

describe('ポイント', () => {
  const [pushup, dips, pullup] = FREE_RAID_SLOTS;
  it('種目倍率 × 個人倍率。設定が無い人・種目は 1.0', () => {
    expect(pointsPerRep(CONFIG, 'me', pushup)).toBe(1.6);
    expect(pointsPerRep(CONFIG, 'me', dips)).toBe(3);
    expect(pointsPerRep(CONFIG, 'me', pullup)).toBe(3);
    expect(pointsPerRep(CONFIG, 'other', dips)).toBe(2.5);
  });
  it('表示', () => {
    expect(formatRate(2.25)).toBe('2.25');
    expect(formatPoints(12345.04)).toBe('12,345');
    expect(formatPoints(1234.56)).toBe('1,234.6');
  });
});

describe('buildFreeRaidState', () => {
  it('期間中の対象種目だけを、人ごとの倍率で足す', () => {
    const s = build([
      post('me', 'p', 10, '2026-12-26T00:00:00'), // 16pt
      post('me', 'd', 10, '2026-12-27T08:00:00'), // 30pt
      post('other', 'p', 10, '2026-12-27T23:59:59'), // 20pt
      post('me', 'p', 99, '2026-12-25T23:59:59'), // 開始前
      post('me', 'p2', 99, '2026-12-27T08:00:00'), // 対象外の種目
    ]);
    expect(s.points).toBe(66);
    expect(s.todayPoints).toBe(50);
    expect(s.remaining).toBe(34);
    expect(s.percent).toBe(66);
    expect([s.day, s.dayCount]).toEqual([2, 9]);
    expect(s.me).toMatchObject({ points: 46, todayPoints: 30, activeDays: 2 });
    expect(s.me.reps).toMatchObject({ pushup: 10, dips: 10 });
    expect(s.days.map((d) => d.points)).toEqual([16, 50]);
    expect(s.members.map((m) => m.userId)).toEqual(['me', 'other', 'today']);
    expect(s.activeCount).toBe(2);
  });

  it('名前が無い人のメールアドレスは出さない', () => {
    const s = build([]);
    expect(s.members.find((m) => m.userId === 'today')?.userName).toBe('名無しさん');
  });

  it('届く直前は 100% にせず、届いたら討伐', () => {
    const near = build([post('other', 's', 99, '2026-12-27T08:00:00')]);
    expect([near.percent, near.cleared]).toEqual([99, false]);
    const done = build([post('other', 's', 100, '2026-12-27T08:00:00')]);
    expect([done.percent, done.cleared, done.remaining]).toEqual([100, true, 0]);
  });
});

describe('sanitizeFreeRaidConfig', () => {
  it('壊れた値は落として既定に戻す', () => {
    expect(sanitizeFreeRaidConfig(null)).toEqual(defaultFreeRaidConfig());
    expect(
      sanitizeFreeRaidConfig({
        goal: 'x',
        exercises: { pushup: 'p', dips: 3, other: 'z' },
        personal: { u: { pushup: 0.8, dips: 9, squat: '1' }, v: null },
      }),
    ).toEqual({
      goal: 10000,
      exercises: { pushup: 'p' },
      personal: { u: { pushup: 0.8 }, v: {} },
    });
  });
});
