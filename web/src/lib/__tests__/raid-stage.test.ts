import { describe, it, expect } from 'vitest';
import {
  FREE_RAID_COUNTER_RATE,
  FREE_RAID_SLOTS,
  attackPoints,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidHpAt,
  freeRaidRegenAt,
  nextStage,
  resolveFreeRaidExercises,
  type FreeRaidConfig,
  type FreeRaidPost,
} from '../free-raid';
import { sanitizeRaidItems } from '../raid-items';
import type { FreeExerciseMap } from '../types';

const D = '2026-12-28';
const jst = (s: string) => new Date(`${s}+09:00`);
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;
const from = (s: string): FreeRaidConfig => ({
  ...defaultFreeRaidConfig(),
  recastFrom: null,
  stageFrom: jst(s).getTime(),
});
const START = from('2026-12-26T07:00:00');
const post = (userId: string, value: number, at: string, slot = 'squat'): FreeRaidPost => ({
  userId,
  exerciseType: slot,
  value,
  date: jst(at),
});
const snack = (at: string) =>
  sanitizeRaidItems(
    { members: { other: { uses: { 1: { item: 'snack', slot: null, at: jst(at).getTime() } } } } },
    FREE_RAID_SLOTS.map((s) => s.id),
  );
const build = (posts: FreeRaidPost[], now: string, { config = START, items = {} } = {}) =>
  buildFreeRaidState({
    dateKey: now.slice(0, 10),
    now: jst(now),
    userId: 'me',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts: posts.filter((p) => p.date <= jst(now)),
    usersMap: {},
    items,
  });

describe('姿ごとの超回復', () => {
  it('8,000・6,000・4,000・2,000を切るごとに 5→8→10→12→15pt になる', () => {
    const rates = [1000, 2001, 4001, 6001, 8001].map((n) => {
      const s = build([post('me', n, `${D}T09:00:00`)], `${D}T09:00:00`);
      return [freeRaidRegenAt(s, s.asOf), nextStage(s, s.asOf)];
    });
    expect(rates).toEqual([
      [5, { hp: 8000, perHour: 8 }],
      [8, { hp: 6000, perHour: 10 }],
      [10, { hp: 4000, perHour: 12 }],
      [12, { hp: 2000, perHour: 15 }],
      [15, null],
    ]);
  });
  it('回復して前の姿に戻ったら、そこからは前の速さになる。画面の体力も同じ', () => {
    // 7,984 から 8pt×2時間で 8,000、そこから 5pt×2時間
    const posts = [post('me', 2016, `${D}T09:00:00`)];
    const s = build(posts, `${D}T09:00:00`);
    expect(build(posts, `${D}T13:00:00`).remaining).toBe(8010);
    expect(freeRaidHpAt(s, jst(`${D}T13:00:00`).getTime())).toBe(8010);
  });
  it('基準の速さを下げると、どの姿でも同じ割合で弱くなる', () => {
    const config = { ...START, regen: [{ from: 0, perHour: 2.5 }] };
    const s = build([post('me', 4001, `${D}T09:00:00`)], `${D}T09:00:00`, { config });
    expect(freeRaidRegenAt(s, s.asOf)).toBe(5);
  });
  it('始まる時刻より前の体力は変えない', () => {
    const posts = [post('me', 5000, `${D}T09:00:00`)];
    const s = build(posts, `${D}T14:00:00`, { config: from(`${D}T12:00:00`) });
    // 3時間は5pt、2時間は10pt
    expect(s.remaining).toBe(5000 + 15 + 20);
  });
});

describe('ボスの反撃', () => {
  const first = post('me', 2100, `${D}T09:00:00`);
  it('姿が変わった後の攻撃だけ、その日の終わりまで全員0.9倍', () => {
    const posts = [
      post('other', 100, `${D}T08:00:00`),
      first,
      post('other', 100, `${D}T09:00:01`),
      post('me', 100, `${D}T23:59:00`),
      post('me', 100, '2026-12-29T00:00:00'),
    ];
    const s = build(posts, '2026-12-29T00:00:00');
    expect(s.points).toBe(100 + 2100 + 90 + 90 + 100);
    expect(s.days.map((d) => d.counters)).toEqual([0, 0, 1, 0]);
    expect(s.counter).toBe(null);
    expect(build(posts, `${D}T10:00:00`).counter).toMatchObject({ form: 2, blocked: false });
  });
  it('1つの姿で1回だけ。回復して戻ってから、また同じ姿になっても反撃しない', () => {
    const posts = [first, post('me', 5, '2026-12-31T09:00:00'), post('me', 600, '2027-01-01T09:00:00')];
    const s = build(posts, '2027-01-01T09:00:00');
    expect(build(posts, '2026-12-31T09:00:00').remaining).toBeGreaterThan(8000);
    expect(s.remaining).toBeLessThan(8000);
    expect(s.days.reduce((n, d) => n + d.counters, 0)).toBe(1);
    expect(s.counter).toBe(null);
  });
  it('差し入れが効いている間は受けない。使う前の攻撃はそのまま', () => {
    const posts = [
      first,
      post('me', 100, `${D}T10:00:00`),
      post('me', 100, `${D}T12:00:00`),
    ];
    const late = build(posts, `${D}T12:00:00`, { items: snack(`${D}T11:00:00`) });
    expect(late.points).toBe(2100 + 90 + 110);
    expect(late.counter).toMatchObject({ blocked: true });
    const early = build(posts, `${D}T12:00:00`, { items: snack(`${D}T08:00:00`) });
    expect(early.points).toBe(2310 + 110 + 110);
  });
  it('ボタンの点と、実際に入る点が同じになる', () => {
    const s = build([first], `${D}T10:00:00`);
    const squat = s.slots.find((x) => x.slot.id === 'squat')!;
    expect(squat.rate).toBe(FREE_RAID_COUNTER_RATE);
    const shown = attackPoints(s, squat, 50);
    const next = build([first, post('me', 50, `${D}T10:00:00`)], `${D}T10:00:00`);
    expect(next.points - s.points).toBeCloseTo(shown, 5);
  });
  it('始まる時刻より前になった姿では反撃しない', () => {
    const config = from(`${D}T12:00:00`);
    const s = build([first, post('me', 10, `${D}T13:00:00`)], `${D}T13:00:00`, { config });
    expect(s.points).toBe(2110);
    expect(s.counter).toBe(null);
  });
  it('倒したら反撃は終わる', () => {
    const s = build([first, post('me', 9500, `${D}T10:00:00`)], `${D}T11:00:00`);
    expect([s.cleared, s.counter]).toEqual([true, null]);
  });
});

describe('あとから攻撃が増えても、もう付いた点と体力は戻らない', () => {
  it('先の攻撃が連鎖で増えても、姿が変わった時刻と、ほかの人の点は動かない', () => {
    // 2,000 のすぐ手前。連鎖で増えたぶんは、3人目がそろった時刻に体力から引く
    const posts = [
      post('me', 1950, `${D}T09:00:00`),
      post('other', 100, `${D}T09:10:00`),
      post('me', 100, `${D}T09:20:00`),
      post('today', 100, `${D}T09:30:00`),
    ];
    const at = (now: string) => build(posts, `${D}T${now}`);
    const before = at('09:29:00');
    const after = at('09:30:00');
    expect(before.points).toBe(1950 + 100 + 90);
    expect(after.points).toBeCloseTo(before.points * 1.1 + 100 * 0.9 * 1.1, 5);
    expect(after.counter?.at).toBe(before.counter?.at);
    expect(after.hpLog.slice(0, before.hpLog.length - 1)).toEqual(before.hpLog.slice(0, -1));
  });
  it('でたらめな順で試しても、体力の線は過去が変わらず、だれの点も減らない', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const t0 = jst('2026-12-27T10:00:00').getTime();
    const slots = FREE_RAID_SLOTS.map((s) => s.id);
    for (let round = 0; round < 20; round++) {
      let t = t0;
      const posts: FreeRaidPost[] = Array.from({ length: 40 }, () => {
        t += rnd() * 5 * 3600000;
        return {
          userId: `u${Math.floor(rnd() * 4)}`,
          exerciseType: slots[Math.floor(rnd() * 5)],
          value: 20 + Math.floor(rnd() * 180),
          date: new Date(t),
        };
      }).filter((p) => p.date < jst('2027-01-03T23:00:00'));
      const config = { ...START, recastFrom: defaultFreeRaidConfig().recastFrom };
      const iso = (d: Date) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 19);
      let prev: ReturnType<typeof build> | null = null;
      for (const p of posts) {
        const s = build(posts, iso(new Date(p.date.getTime() + 1000)), { config });
        if (prev) {
          const n = prev.hpLog.length - 1;
          expect(s.hpLog.slice(0, n)).toEqual(prev.hpLog.slice(0, n));
          const was = Object.fromEntries(prev.members.map((m) => [m.userId, m.points]));
          s.members.forEach((m) => expect(m.points).toBeGreaterThanOrEqual((was[m.userId] || 0) - 0.01));
        }
        prev = s;
      }
    }
  });
});
