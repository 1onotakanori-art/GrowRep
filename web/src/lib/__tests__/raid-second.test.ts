import { describe, it, expect } from 'vitest';
import {
  FREE_RAID_COUNTER_RATE,
  FREE_RAID_SECOND_RATIO,
  FREE_RAID_SLOTS,
  attackPoints,
  bossForm,
  bossMood,
  bossName,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidHpAt,
  freeRaidRegenAt,
  raidResultLabel,
  resolveFreeRaidExercises,
  type FreeRaidConfig,
  type FreeRaidPost,
} from '../free-raid';
import type { FreeExerciseMap } from '../types';

const jst = (s: string) => new Date(`${s}+09:00`);
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;
const CONFIG: FreeRaidConfig = {
  ...defaultFreeRaidConfig(),
  recastFrom: null,
  secondFrom: jst('2026-12-31T12:00:00').getTime(),
  // 第三形態より後は raid-third.test.ts で見る
  thirdFrom: Infinity,
};
const post = (userId: string, value: number, at: string, slot = 'dips'): FreeRaidPost => ({
  userId,
  exerciseType: slot,
  value,
  date: jst(at),
});
const build = (posts: FreeRaidPost[], now: string, config = CONFIG) =>
  buildFreeRaidState({
    dateKey: now >= '2027-01-05' ? '2027-01-04' : now.slice(0, 10),
    now: jst(now),
    userId: 'me',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts: posts.filter((p) => p.date <= jst(now)),
    usersMap: { me: { userName: 'わたし' }, other: { userName: 'なかま' } },
  });
// ディップスは1回2.5pt。1/1 は弱点なので3pt
const KILL = '2027-01-01T13:00:00';
const kill = [post('other', 100, '2026-12-27T09:00:00'), post('me', 9000, KILL)];

describe('第二形態', () => {
  it('倒すとすぐに、第二形態が満タンで出てくる。端末の時計が遅れていても同じ', () => {
    const same = build(kill, KILL);
    expect([same.round, same.remaining]).toEqual([2, same.goal]);
    const slow = buildFreeRaidState({
      dateKey: '2027-01-01',
      now: jst('2027-01-01T12:59:00'),
      userId: 'me',
      config: CONFIG,
      exercises: resolveFreeRaidExercises(EXERCISES, CONFIG),
      posts: kill,
      usersMap: {},
    });
    expect([slow.round, slow.goal, slow.remaining]).toEqual([2, same.goal, same.goal]);
    const s = build(kill, '2027-01-01T13:00:01');
    expect([s.round, s.cleared, s.finisher, s.kills[0]?.finisher]).toEqual([2, false, null, 'わたし']);
    expect(s.remaining).toBe(s.goal);
    expect(s.bornAt).toBe(jst(KILL).getTime());
    expect([bossName(s.round), bossMood(2, bossForm(s.remaining, s.goal, 2))]).toEqual(['真・鏡餅', '第二形態']);
  });
  it('体力は、最初のボスを1日に削った量 × 残り日数 × 割合', () => {
    const s = build(kill, '2027-01-01T13:00:01');
    // 6.25日で倒し、残りは約2.46日。超回復で戻ったぶんも削った量に入る
    const healed = s.hpLog.reduce(
      (n, p, i, a) => n + (i && !p.born ? Math.max(0, p.hp - a[i - 1].hp) : 0),
      0,
    );
    const raw = ((10000 + healed) / 6.25) * (59 / 24) * FREE_RAID_SECOND_RATIO;
    expect(s.goal).toBe(Math.round(raw / 100) * 100);
    // だれがいつ計算しても、後の攻撃が増えても変わらない
    const later = build([...kill, post('me', 100, '2027-01-02T09:00:00')], '2027-01-03T09:00:00');
    expect(later.goal).toBe(s.goal);
    expect(later.hpLog.slice(0, 5)).toEqual(s.hpLog.slice(0, 5));
  });
  it('余ったダメージと、同時に投稿した残りのセットは持ち越さない。点には全部入る', () => {
    const before = build(kill, '2027-01-01T13:00:01');
    const s = build([...kill, post('me', 100, KILL)], '2027-01-01T13:00:01');
    expect(s.remaining).toBe(s.goal);
    expect(s.points).toBeGreaterThan(before.points);
  });
  it('倒す前の攻撃があとから連鎖で増えても、第二形態の体力は減らない', () => {
    const posts = [
      post('other', 50, '2027-01-01T12:30:00'),
      ...kill,
      post('third', 10, '2027-01-01T13:30:00'),
    ].sort((a, b) => +a.date - +b.date);
    const s = build(posts, '2027-01-01T13:30:00');
    const hit = s.attacks[0];
    expect(hit.chain).toBe(true);
    expect(s.goal - s.remaining).toBeCloseTo(hit.points, 5);
  });
  it('本番に出す前に倒していたら、出した時刻に出てくる。その間の攻撃は点だけ', () => {
    const early = [post('me', 9000, '2026-12-31T08:00:00'), post('other', 100, '2026-12-31T10:00:00')];
    expect(build(early, '2026-12-31T11:59:59')).toMatchObject({ round: 1, cleared: true });
    const s = build(early, '2026-12-31T12:00:01');
    expect([s.round, s.remaining]).toEqual([2, s.goal]);
    expect(s.bornAt).toBe(jst('2026-12-31T12:00:00').getTime());
    expect(s.members.find((m) => m.userId === 'other')!.points).toBeGreaterThan(0);
  });
  it('超回復は1時間10pt。満タンは超えない。開いたままの画面も同じ', () => {
    const posts = [...kill, post('me', 100, '2027-01-01T14:00:00')];
    const s = build(posts, '2027-01-01T14:00:00');
    expect(freeRaidRegenAt(s, s.asOf)).toBe(10);
    const five = build(posts, '2027-01-01T19:00:00');
    expect(five.remaining - s.remaining).toBeCloseTo(50, 5);
    expect(freeRaidHpAt(s, jst('2027-01-01T19:00:00').getTime())).toBeCloseTo(five.remaining, 5);
  });
  it('半分を切ると1回だけ反撃し、その日の終わりまで0.9倍。最初のボスの反撃は引き継がない', () => {
    const born = build(kill, '2027-01-01T13:00:01');
    expect(born.counter).toBe(null);
    const half = Math.ceil(born.goal / 2 / 2.5) + 1;
    const first = [post('other', 1700, '2027-01-01T12:00:00'), ...kill];
    const plain = build([...first, post('me', 10, '2027-01-01T14:00:00')], '2027-01-01T14:00:00');
    expect(plain.attacks[0].points).toBeCloseTo(30, 5);
    const posts = [...kill, post('me', half, '2027-01-02T09:00:00'), post('me', 10, '2027-01-02T10:00:00')];
    const s = build(posts, '2027-01-02T10:00:00');
    expect(s.counter).toMatchObject({ round: 2, form: 2, blocked: false });
    const dips = s.slots.find((x) => x.slot.id === 'dips')!;
    const shown = attackPoints(s, dips, 10);
    const base = build([...posts, post('me', 10, '2027-01-02T10:00:30')], '2027-01-02T10:00:30');
    expect(base.points - s.points).toBeCloseTo(shown, 5);
    expect(shown).toBeCloseTo(dips.rate * 10, 5);
    expect(FREE_RAID_COUNTER_RATE).toBe(0.9);
    const next = build([...posts, post('me', 10, '2027-01-03T10:00:00')], '2027-01-03T10:00:00');
    expect(next.counter).toBe(null);
  });
  it('第三形態を出す前なら、倒した姿のまま待つ', () => {
    const posts = [...kill, post('other', 5000, '2027-01-02T09:00:00')];
    const s = build(posts, '2027-01-03T09:00:00');
    expect([s.round, s.cleared, s.finisher, s.kills[0]?.finisher]).toEqual([2, true, 'なかま', 'わたし']);
    expect(raidResultLabel(s)).toBe('討伐完了');
    expect(s.remaining).toBe(0);
  });
  it('終わりまでに倒しきれなければ、第二形態のまま、残りの体力で終わる', () => {
    const s = build(kill, '2027-01-05T00:00:00');
    expect([s.over, s.round, s.cleared]).toEqual([true, 2, false]);
    expect(raidResultLabel(s)).toMatch(/^残り [\d,]+pt$/);
    expect(raidResultLabel(build([], '2027-01-05T00:00:00'))).toBe('残り 10,000pt');
  });
  it('体力の線で、出てきたぶんは攻撃にも超回復にも数えない', () => {
    const s = build(kill, '2027-01-01T13:00:01');
    const jump = s.hpLog.findIndex((p) => p.born);
    expect([s.hpLog[jump - 1].hp, s.hpLog[jump].hp]).toEqual([0, s.goal]);
    const today = s.hpDays[s.hpDays.length - 1];
    expect(today.hp).toBe(s.goal);
    expect(today.healed).toBeLessThan(150);
    expect(today.damage).toBeGreaterThan(9000);
  });
  it('終わる間際に倒しても、体力は最低のぶんがある', () => {
    const s = build([post('me', 9000, '2027-01-03T23:00:00')], '2027-01-03T23:10:00');
    expect([s.round, s.goal]).toEqual([2, 300]);
  });
});

describe('第二形態を足しても、付いた点と過去の体力は動かない', () => {
  it('でたらめな順で試しても、前の体力の線がそのまま残り、だれの点も減らない', () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const slots = FREE_RAID_SLOTS.map((s) => s.id);
    const iso = (d: Date) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 23);
    let born = 0;
    for (let n = 0; n < 15; n++) {
      let t = jst('2026-12-30T10:00:00').getTime();
      const posts = [post('u1', 2600 + n * 100, '2026-12-29T09:00:00')];
      for (let i = 0; i < 45; i++) {
        t += rnd() * 4 * 3600000;
        posts.push({
          userId: `u${Math.floor(rnd() * 4)}`,
          exerciseType: slots[Math.floor(rnd() * 5)],
          value: 20 + Math.floor(rnd() * 180),
          date: new Date(t),
        });
      }
      const config = { ...CONFIG, recastFrom: defaultFreeRaidConfig().recastFrom };
      let prev: ReturnType<typeof build> | null = null;
      for (const p of posts.filter((x) => x.date < jst('2027-01-03T23:00:00'))) {
        const s = build(posts, iso(new Date(p.date.getTime() + 1000)), config);
        if (prev) {
          const k = prev.hpLog.length - 1;
          expect(s.hpLog.slice(0, k)).toEqual(prev.hpLog.slice(0, k));
          if (prev.round === 2) expect(s.goal).toBe(prev.goal);
          const was = Object.fromEntries(prev.members.map((m) => [m.userId, m.points]));
          s.members.forEach((m) => expect(m.points).toBeGreaterThanOrEqual((was[m.userId] || 0) - 0.01));
        }
        prev = s;
      }
      if (prev!.round === 2) born += 1;
    }
    expect(born).toBeGreaterThan(5);
  });
});
