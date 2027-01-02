import { describe, it, expect } from 'vitest';
import {
  FREE_RAID_COIN_KILL,
  FREE_RAID_LATER_BOSSES,
  FREE_RAID_SLOTS,
  attackPoints,
  bossMood,
  bossName,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidHpAt,
  freeRaidRegenAt,
  freeRaidSurgeUntil,
  raidResultLabel,
  resolveFreeRaidExercises,
  type FreeRaidConfig,
  type FreeRaidPost,
  type FreeRaidState,
} from '../free-raid';
import { checkPull, emptyRaidItems, type RaidItemsData } from '../raid-items';
import type { FreeExerciseMap } from '../types';

const jst = (s: string) => new Date(`${s}+09:00`);
const ms = (s: string) => jst(s).getTime();
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;
const CONFIG: FreeRaidConfig = {
  ...defaultFreeRaidConfig(),
  recastFrom: null,
  secondFrom: ms('2026-12-31T12:00:00'),
  thirdFrom: ms('2027-01-01T18:00:00'),
  finalSurgeFrom: Infinity,
};
const post = (userId: string, value: number, at: string, slot = 'squat'): FreeRaidPost => ({
  userId,
  exerciseType: slot,
  value,
  date: jst(at),
});
const build = (
  posts: FreeRaidPost[],
  now: string,
  { config = CONFIG, items = {} }: { config?: FreeRaidConfig; items?: RaidItemsData } = {},
) =>
  buildFreeRaidState({
    dateKey: now >= '2027-01-05' ? '2027-01-04' : now.slice(0, 10),
    now: jst(now),
    userId: 'me',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts: posts.filter((p) => p.date <= jst(now)),
    usersMap: { me: { userName: 'わたし' }, other: { userName: 'なかま' } },
    items,
  });
/** スクワットは1回1pt（1/4だけ弱点で1.2pt）。第二形態を 1/1 20:00 に倒すまで */
const KILL2 = '2027-01-01T20:00:00';
const upTo2 = [
  post('other', 2000, '2026-12-28T20:00:00'),
  post('other', 3000, '2026-12-30T10:00:00'),
  post('me', 12000, '2026-12-31T17:00:00'),
  post('other', 9000, KILL2),
];
const pts = (s: FreeRaidState) => s.members.reduce((n, m) => n + m.points, 0);

describe('第三形態と最終形態', () => {
  it('第二形態を倒すとすぐ第三形態、それを倒すと最終形態、最後まで倒すと完全討伐', () => {
    const s = build(upTo2, '2027-01-01T20:00:01');
    expect([s.round, s.remaining, s.cleared]).toEqual([3, s.goal, false]);
    expect([bossName(3), bossMood(3, 1), bossMood(3, 2)]).toEqual(['鋼・鏡餅', '第三形態', '第三形態・本気']);
    const posts = [...upTo2, post('me', 9000, '2027-01-02T20:00:00')];
    const last = build(posts, '2027-01-02T20:00:01');
    expect([last.round, last.remaining, last.bornAt]).toEqual([4, last.goal, ms('2027-01-02T20:00:00')]);
    expect(bossName(4)).toBe('極・鏡餅');
    const done = build([...posts, post('other', 9000, '2027-01-04T10:00:00')], '2027-01-04T12:00:00');
    expect([done.round, done.cleared, raidResultLabel(done)]).toEqual([4, true, '完全討伐']);
    expect(done.kills.map((k) => [k.round, k.finisher])).toEqual([
      [1, 'わたし'], [2, 'なかま'], [3, 'わたし'], [4, 'なかま'],
    ]);
  });
  it('体力は、倒す直前の3日に削った勢い × 1/4の終わりまでの日数 × 割合', () => {
    const s = build(upTo2, '2027-01-01T20:00:01');
    // 直前の3日（12/29 20:00 から）に当たったぶん。12/28 の攻撃は入らない
    const log = s.hpLog;
    const damage = log.reduce(
      (n, p, i) =>
        n + (i && !p.born && p.at === log[i - 1].at && p.at > ms('2026-12-29T20:00:00')
          ? log[i - 1].hp - p.hp
          : 0),
      0,
    );
    const raw = (damage / 3) * (76 / 24) * FREE_RAID_LATER_BOSSES[3].ratio;
    expect(s.goal).toBe(Math.round(raw / 100) * 100);
    const later = build([...upTo2, post('me', 50, '2027-01-02T09:00:00')], '2027-01-03T09:00:00');
    expect([later.round, later.goal]).toEqual([3, s.goal]);
  });
  it('最終形態の体力は、1/4の昼までの日数で決まる。遅く出てきても、残り時間の半分ぶんはある', () => {
    const goalAt = (at: string) => {
      const s = build([...upTo2, post('me', 9000, at)], `${at.slice(0, 17)}01`);
      const from = ms(at) - 3 * 86400000;
      const damage = s.hpLog.reduce(
        (n, p, i, log) => n + (i && !p.born && p.at === log[i - 1].at && p.at > from ? log[i - 1].hp - p.hp : 0),
        0,
      );
      return [s.round, s.goal, damage / 3] as const;
    };
    const [round, goal, perDay] = goalAt('2027-01-01T22:00:00');
    expect([round, goal]).toEqual([4, Math.round((perDay * (62 / 24) * 0.85) / 100) * 100]);
    const [late, lateGoal, latePerDay] = goalAt('2027-01-04T10:00:00');
    expect([late, lateGoal]).toEqual([4, Math.round((latePerDay * (7 / 24) * 0.85) / 100) * 100]);
  });
  it('出す前に第二形態を倒していたら、出した時刻に満タンで出てくる。その間の攻撃は点だけ', () => {
    const early = [...upTo2.slice(0, 3), post('other', 9000, '2027-01-01T15:00:00'), post('me', 70, '2027-01-01T16:00:00')];
    const wait = build(early, '2027-01-01T17:59:59');
    expect([wait.round, wait.cleared, raidResultLabel(wait)]).toEqual([2, true, '討伐完了']);
    const s = build(early, '2027-01-01T18:00:01');
    expect([s.round, s.bornAt, s.remaining]).toEqual([3, CONFIG.thirdFrom, s.goal]);
    expect(pts(s)).toBe(pts(wait));
  });
  it('反撃は形態が進むほど強く、その日の終わりまで。重なったら強いほう', () => {
    const g3 = build(upTo2, '2027-01-01T20:00:01').goal;
    const half = [...upTo2, post('me', g3 * 0.5 + 200, '2027-01-02T09:00:00')];
    const s = build(half, '2027-01-02T09:30:00');
    expect(s.counter).toMatchObject({ round: 3, form: 2, now: 0.9, blocked: false, halved: false });
    const squat = s.slots.find((x) => x.slot.id === 'squat')!;
    expect(attackPoints(s, squat, 100)).toBeCloseTo(90, 5);
    expect(build(half, '2027-01-03T00:10:00').counter).toBe(null);

    const gold = [...half, post('me', 9000, '2027-01-02T20:00:00')];
    const born = build(gold, '2027-01-02T20:00:01');
    expect(born.counter).toBe(null);
    const g4 = born.goal;
    const a = [...gold, post('me', g4 * 0.5 + 200, '2027-01-03T09:00:00')];
    expect(build(a, '2027-01-03T09:01:00').counter).toMatchObject({ round: 4, form: 2, now: 0.85 });
    const b = [...a, post('me', (g4 * 0.25) / 0.85, '2027-01-03T12:00:00')];
    expect(build(b, '2027-01-03T12:01:00').counter).toMatchObject({ round: 4, form: 3, now: 0.8 });
    // 1回で2つ先の姿まで進んだときも、強いほう
    const jump = [...gold, post('me', g4 * 0.8 + 200, '2027-01-03T09:00:00')];
    expect(build(jump, '2027-01-03T09:01:00').counter).toMatchObject({ form: 3, now: 0.8 });
  });
  it('差し入れは、第三形態からは反撃を半分だけ防ぐ。第二形態では全部防ぐ', () => {
    const items = (at: string): RaidItemsData => ({
      other: { ...emptyRaidItems(), prizes: ['snack'], uses: [{ item: 'snack', slot: null, at: ms(at) }] },
    });
    const g3 = build(upTo2, '2027-01-01T20:00:01').goal;
    const half = [...upTo2, post('me', g3 * 0.5 + 200, '2027-01-02T09:00:00')];
    const s = build(half, '2027-01-02T10:00:00', { items: items('2027-01-02T09:30:00') });
    expect(s.counter).toMatchObject({ blocked: false, halved: true });
    expect(s.counter!.now).toBeCloseTo(0.95, 10);
    const squat = s.slots.find((x) => x.slot.id === 'squat')!;
    expect(squat.rate).toBeCloseTo(1.1 * 0.95, 1);

    const g2 = build(upTo2.slice(0, 3), '2026-12-31T17:00:01').goal;
    const two = [...upTo2.slice(0, 3), post('other', g2 * 0.5 + 200, '2027-01-01T09:00:00')];
    const t = build(two, '2027-01-01T10:00:00', { items: items('2027-01-01T09:30:00') });
    expect(t.counter).toMatchObject({ round: 2, now: 1, blocked: true, halved: false });
  });
  it('超回復は、鋼が10→12pt、極が14→15→16pt', () => {
    const at = (round: 3 | 4) => FREE_RAID_LATER_BOSSES[round].regen.map((r) => Math.round(r * 50) / 10);
    expect([at(3), at(4)]).toEqual([[10, 12], [14, 15, 16]]);
    const g3 = build(upTo2, '2027-01-01T20:00:01').goal;
    const hit = [...upTo2, post('me', 100, '2027-01-02T09:00:00')];
    const s = build(hit, '2027-01-02T09:00:00');
    expect(freeRaidRegenAt(s, s.asOf)).toBe(10);
    const low = build([...upTo2, post('me', g3 * 0.5 + 300, '2027-01-02T09:00:00')], '2027-01-02T09:00:00');
    expect(freeRaidRegenAt(low, low.asOf)).toBe(12);
  });
  it('第二形態の体力は、期間を1/4まで延ばしても変わらない', () => {
    // 1/3の終わりまでの日数で決めた値。1/4までで計算し直すと大きくなってしまう
    const s = build(upTo2.slice(0, 3), '2026-12-31T17:00:01');
    const healed = s.hpLog.reduce((n, p, i, a) => n + (i && !p.born ? Math.max(0, p.hp - a[i - 1].hp) : 0), 0);
    const perDay = (10000 + healed) / ((ms('2026-12-31T17:00:00') - ms('2026-12-26T07:00:00')) / 86400000);
    expect(s.goal).toBe(Math.round((perDay * (79 / 24) * 0.6) / 100) * 100);
  });
});

describe('残り4分の1からの超回復', () => {
  const g3 = build(upTo2, '2027-01-01T20:00:01').goal;
  const heal = g3 * 0.25;
  const on = '2027-01-02T09:00:00';
  // 懸垂が弱点の日。9:00 に残りを g3 の 20% にする（それまでの13時間で満タンのまま）
  const low = [...upTo2, post('me', g3 * 0.8, on)];
  const off = { ...CONFIG, surgeFrom: Infinity };

  it('第三形態が4分の1を切ると、1時間かけて最大体力の4分の1を足して回復し、そこで止まる', () => {
    const s = build(low, on);
    expect(s.surge).toEqual({ from: ms(on), until: ms(on) + 3600000, perHour: heal, used: 1 });
    expect(s.remaining).toBeCloseTo(g3 * 0.2, 1);
    expect(freeRaidSurgeUntil(s, s.asOf)).toBe(ms('2027-01-02T10:00:00'));
    // 画面を開いたままの計算と、読み直した計算が同じ。ふだんの超回復（12pt）も続く
    for (const [at, back] of [['09:30:00', heal / 2 + 6], ['10:00:00', heal + 12], ['11:00:00', heal + 24]] as const) {
      const now = `2027-01-02T${at}`;
      expect(build(low, now).remaining).toBeCloseTo(g3 * 0.2 + back, 1);
      expect(freeRaidHpAt(s, ms(now))).toBeCloseTo(g3 * 0.2 + back, 1);
    }
    expect(freeRaidSurgeUntil(s, ms('2027-01-02T10:00:00'))).toBe(null);
  });
  it('回復は1回だけ。半分より上に戻っても、反撃も2回目は起きない', () => {
    const posts = [
      ...low,
      post('me', 10, '2027-01-02T09:20:00'),
      // 終わった後にもう一度、半分と4分の1を切る
      post('other', g3 * 0.3, '2027-01-02T12:00:00'),
    ];
    const s = build(posts, '2027-01-02T13:00:00');
    expect(s.round).toBe(3);
    expect(s.remaining).toBeLessThan(g3 * 0.25);
    expect(s.surge!.from).toBe(ms(on));
    expect(freeRaidSurgeUntil(s, s.asOf)).toBe(null);
    expect(s.days[s.days.length - 1].counters).toBe(1);
  });
  it('回復の途中でも攻撃は効き、倒せばそこで終わる', () => {
    const s = build([...low, post('other', g3, '2027-01-02T09:30:00')], '2027-01-02T09:30:01');
    expect(s.kills.map((k) => [k.round, k.at])).toContainEqual([3, ms('2027-01-02T09:30:00')]);
    expect([s.round, s.surge, freeRaidSurgeUntil(s, s.asOf)]).toEqual([4, null, null]);
  });
  it('一撃で倒したときと、第二形態・最終形態では起きない', () => {
    const killed = build([...upTo2, post('me', 9000, on)], on.replace('09:00:00', '09:00:01'));
    expect([killed.round, killed.surge]).toEqual([4, null]);
    const g4 = killed.goal;
    const last = build(
      [...upTo2, post('me', 9000, on), post('other', g4 * 0.85, '2027-01-03T09:00:00')],
      '2027-01-03T09:30:00',
    );
    expect([last.round, last.surge]).toEqual([4, null]);
    expect(last.remaining).toBeLessThan(g4 * 0.25);
  });
  it('決まりが始まる時刻より前は変えず、もう切っていたらその時刻から1時間。開いたままの画面も同じ', () => {
    const config = { ...CONFIG, surgeFrom: ms('2027-01-02T09:30:00') };
    const s = build(low, '2027-01-02T09:10:00', { config });
    const was = build(low, '2027-01-02T09:10:00', { config: off });
    expect([s.surge, s.hpLog]).toEqual([null, was.hpLog]);
    const after = build(low, '2027-01-02T10:00:00', { config });
    expect(after.surge).toMatchObject({ from: config.surgeFrom, until: ms('2027-01-02T10:30:00') });
    expect(after.remaining).toBeCloseTo(g3 * 0.2 + 12 + heal / 2, 1);
    expect(freeRaidHpAt(s, ms('2027-01-02T10:00:00'))).toBeCloseTo(after.remaining, 1);
    expect(freeRaidSurgeUntil(s, ms('2027-01-02T10:00:00'))).toBe(ms('2027-01-02T10:30:00'));
  });
  it('始まる前に倒していたら、討伐は取り消さない', () => {
    const posts = [...low, post('other', g3, '2027-01-02T09:10:00')];
    const config = { ...CONFIG, surgeFrom: ms('2027-01-02T09:30:00') };
    const s = build(posts, '2027-01-02T11:00:00', { config });
    const was = build(posts, '2027-01-02T11:00:00', { config: off });
    expect([s.kills, s.hpLog, s.goal]).toEqual([was.kills, was.hpLog, was.goal]);
  });
  it('第三形態の間は、点もコインも変わらない', () => {
    const posts = [...low, post('other', 20, '2027-01-02T09:40:00', 'dips'), post('me', 50, '2027-01-02T12:00:00')];
    const a = build(posts, '2027-01-02T13:00:00');
    const b = build(posts, '2027-01-02T13:00:00', { config: off });
    expect([a.round, b.round]).toEqual([3, 3]);
    expect(a.remaining - b.remaining).toBeGreaterThan(heal * 0.9);
    expect([a.members, a.history]).toEqual([b.members, b.history]);
    expect(a.coins).toEqual(b.coins);
  });
});

describe('最終形態は、予定より早いときだけ超回復する', () => {
  // 1/2 12:00 に出てくる。予定は 1/4 12:00 に倒れるので、24時間たった 1/3 12:00 の予定は半分
  const BORN = '2027-01-02T12:00:00';
  const config = { ...CONFIG, surgeFrom: Infinity, finalSurgeFrom: ms(BORN) };
  const upTo3 = [...upTo2, post('other', 9000, BORN)];
  const g = build(upTo3, '2027-01-02T12:00:01', { config }).goal;
  const H = 3600000;
  const plan = (at: string) => (g * (ms('2027-01-04T12:00:00') - ms(at))) / (48 * H);
  /** at に、残りを最大体力の r 倍にする攻撃 */
  const hitTo = (posts: FreeRaidPost[], at: string, r: number) => {
    const before = build(posts, at, { config });
    const rate = before.counter?.now ?? 1;
    return [...posts, post('me', (before.remaining - g * r) / rate, at)];
  };
  const early = hitTo(upTo3, '2027-01-02T18:00:00', 0.49);

  it('早く半分を切ると、1時間かけて回復する。1回の上限は最大体力の4分の1', () => {
    const s = build(early, '2027-01-02T18:00:00', { config });
    expect([s.round, s.surge!.used, freeRaidSurgeUntil(s, s.asOf)]).toEqual([4, 1, ms('2027-01-02T19:00:00')]);
    // 予定は87.5%残っているはずなので、差は4分の1より大きい
    expect(s.surge!.perHour).toBeCloseTo(g * 0.25, 5);
    const after = build(early, '2027-01-02T19:00:00', { config });
    expect(after.remaining).toBeGreaterThan(g * 0.74);
    expect(freeRaidHpAt(s, after.asOf)).toBeCloseTo(after.remaining, 1);
    expect(freeRaidSurgeUntil(after, after.asOf)).toBe(null);
  });
  it('少しだけ早いときは、予定の体力に届くぶんだけ。遅れているときは回復しない', () => {
    const at = '2027-01-03T09:00:00';
    const s = build(hitTo(upTo3, at, 0.49), at, { config });
    expect(s.surge!.perHour).toBeCloseTo(plan(at) - s.remaining, 0);
    const late = '2027-01-03T18:00:00';
    const t = build(hitTo(upTo3, late, 0.49), late, { config });
    expect([t.surge!.used, t.surge!.perHour, freeRaidSurgeUntil(t, t.asOf)]).toEqual([1, 0, null]);
    const off = build(hitTo(upTo3, late, 0.49), '2027-01-04T10:00:00', { config: { ...config, finalSurgeFrom: Infinity } });
    expect(build(hitTo(upTo3, late, 0.49), '2027-01-04T10:00:00', { config }).remaining).toBe(off.remaining);
  });
  it('4分の1でももう1回。同じ境目では2回目は起きず、反撃も増えない', () => {
    const again = hitTo(early, '2027-01-02T22:00:00', 0.45);
    expect(build(again, '2027-01-02T22:00:00', { config }).surge!.from).toBe(ms('2027-01-02T18:00:00'));
    const low = hitTo(again, '2027-01-03T08:00:00', 0.2);
    const s = build(low, '2027-01-03T08:00:00', { config });
    expect([s.surge!.from, s.surge!.used]).toEqual([ms('2027-01-03T08:00:00'), 2]);
    const last = hitTo(low, '2027-01-03T12:00:00', 0.1);
    const t = build(last, '2027-01-03T13:00:00', { config });
    expect([t.surge!.used, freeRaidSurgeUntil(t, t.asOf)]).toEqual([2, null]);
    expect(t.days.reduce((n, d) => n + d.counters, 0) - build(upTo3, '2027-01-02T12:00:01', { config }).days.reduce((n, d) => n + d.counters, 0)).toBe(2);
  });
  it('一撃で半分と4分の1を続けて切っても、回復の途中で4分の1を切っても、予定の体力は超えない', () => {
    const at = '2027-01-03T06:00:00';
    const jump = build(hitTo(upTo3, at, 0.2), at, { config });
    expect([jump.surge!.used, jump.surge!.perHour]).toEqual([2, expect.closeTo(plan(at) - jump.remaining, 0)]);
    const first = hitTo(upTo3, '2027-01-03T11:00:00', 0.49);
    const half = '2027-01-03T11:30:00';
    const s = build(hitTo(first, half, 0.249), half, { config });
    expect(s.surge).toMatchObject({ used: 2, from: ms(half) });
    expect(s.remaining + s.surge!.perHour).toBeCloseTo(plan(half), 0);
  });
  it('決まりが始まる時刻より前の体力は変えない。もう切っていたら、その時刻から始まる', () => {
    const from = ms('2027-01-02T20:00:00');
    const later = { ...config, finalSurgeFrom: from };
    const off = { ...config, finalSurgeFrom: Infinity };
    const s = build(early, '2027-01-02T19:59:00', { config: later });
    expect([s.surge, s.hpLog]).toEqual([null, build(early, '2027-01-02T19:59:00', { config: off }).hpLog]);
    const t = build(early, '2027-01-02T20:30:00', { config: later });
    expect(t.surge).toMatchObject({ from, used: 1 });
    expect(freeRaidHpAt(s, t.asOf)).toBeCloseTo(t.remaining, 1);
  });
});

describe('形態を足しても、付いた点と過去の体力は動かない', () => {
  it('でたらめな順で試しても、後の攻撃で前の体力の線と点が変わらない', () => {
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const slots = FREE_RAID_SLOTS.map((s) => s.id);
    const iso = (d: Date) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 23);
    const config = { ...CONFIG, recastFrom: defaultFreeRaidConfig().recastFrom, finalSurgeFrom: CONFIG.thirdFrom };
    const seen = new Set<number>();
    for (let n = 0; n < 10; n++) {
      let t = ms('2026-12-30T10:00:00');
      const posts = [post('u1', 4000 + n * 300, '2026-12-29T09:00:00')];
      for (let i = 0; i < 60; i++) {
        t += rnd() * 4 * 3600000;
        posts.push({
          userId: `u${Math.floor(rnd() * 4)}`,
          exerciseType: slots[Math.floor(rnd() * 5)],
          value: 40 + Math.floor(rnd() * 220),
          date: new Date(t),
        });
      }
      let prev: FreeRaidState | null = null;
      for (const p of posts.filter((x) => x.date < jst('2027-01-04T23:00:00'))) {
        const s: FreeRaidState = build(posts, iso(new Date(p.date.getTime() + 1000)), { config });
        if (prev) {
          const k = prev.hpLog.length - 1;
          expect(s.hpLog.slice(0, k)).toEqual(prev.hpLog.slice(0, k));
          if (prev.round === s.round) expect(s.goal).toBe(prev.goal);
          const was = Object.fromEntries(prev.members.map((m) => [m.userId, m.points]));
          s.members.forEach((m) => expect(m.points).toBeGreaterThanOrEqual((was[m.userId] || 0) - 0.01));
        }
        prev = s;
        seen.add(s.round);
      }
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4]);
  });
  it('第二形態を倒すと、攻撃していない人にも討伐ボーナスが1回だけ付く', () => {
    const bonus = FREE_RAID_COIN_KILL[2]!;
    const coinsOf = (userId: string, posts: FreeRaidPost[], now: string) =>
      buildFreeRaidState({
        dateKey: now.slice(0, 10),
        now: jst(now),
        userId,
        config: CONFIG,
        exercises: resolveFreeRaidExercises(EXERCISES, CONFIG),
        posts: posts.filter((p) => p.date <= jst(now)),
        usersMap: { me: { userName: 'わたし' }, other: { userName: 'なかま' }, rest: { userName: 'おやすみ' } },
        items: {},
      }).coins;
    const before = coinsOf('rest', upTo2, '2027-01-01T19:59:59');
    expect([before.earned, before.killBonus]).toEqual([0, 0]);
    const after = coinsOf('rest', upTo2, '2027-01-01T20:00:01');
    expect([after.earned, after.total, after.killBonus]).toEqual([bonus, bonus, bonus]);
    // 攻撃した人は、記録のぶんに足される
    expect(coinsOf('me', upTo2, '2027-01-02T08:00:00').earned).toBe(1 + bonus);
    const posts = [...upTo2, post('other', 9000, '2027-01-02T20:00:00')];
    // 第三形態を倒すと、全員に第三形態のぶんも付く。最終形態のぶんは無い
    const third = FREE_RAID_COIN_KILL[3]!;
    expect(third).toBe(20);
    const two = coinsOf('rest', posts, '2027-01-03T08:00:00');
    expect([two.earned, two.total, two.killBonus]).toEqual([bonus + third, bonus + third, bonus + third]);
    expect(coinsOf('me', posts, '2027-01-03T08:00:00').earned).toBe(1 + bonus + third);
    const all = [...posts, post('other', 30000, '2027-01-03T20:00:00')];
    expect(coinsOf('rest', all, '2027-01-03T21:00:00').killBonus).toBe(bonus + third);
    // ボーナスで引ける回数は、引くときの検査とも合う
    const pulled = { ...emptyRaidItems(), pulled: bonus / 2, nextPull: bonus / 2 + 1 };
    const at = ms('2027-01-02T08:00:00');
    expect(checkPull({ ...pulled, pulled: bonus / 2 - 1, nextPull: bonus / 2 }, bonus / 2, after.earned, at)).toBeNull();
    expect(checkPull(pulled, bonus / 2 + 1, after.earned, at)).toBe('coins');
  });
});
