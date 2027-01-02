import { describe, it, expect } from 'vitest';
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  resolveFreeRaidExercises,
  type FreeRaidPost,
  type FreeRaidRound,
  type FreeRaidState,
} from '../free-raid';
import {
  buildRecap,
  cellTotal,
  isRecapOnHome,
  isRecapOpen,
  recapBossAt,
  recapClock,
  recapCount,
  recapDayAt,
  recapPeak,
  recapPicked,
  recapPlayAt,
  recapRows,
  recapSums,
  recapTimeAt,
} from '../raid-recap';
import type { FreeExerciseMap, UserData } from '../types';

const ms = (s: string) => Date.parse(`${s}+09:00`);
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;
const USERS = {
  a: { userName: 'りんご' },
  b: { userName: 'みかん' },
  c: { userName: 'ぶどう' },
} as unknown as Record<string, UserData>;

/** 3人が2時間おきに、いろいろな種目を続ける。最初のボスを倒すところまで進む */
const POSTS: FreeRaidPost[] = Array.from({ length: 96 }, (_, i) => ({
  userId: 'abc'[i % 3],
  exerciseType: FREE_RAID_SLOTS[i % 5].id,
  value: 30 + ((i * 17) % 60),
  date: new Date(ms('2026-12-26T07:10:00') + i * 2 * 3600000),
}));
const stateOf = (posts: FreeRaidPost[], now: string): FreeRaidState => {
  const config = defaultFreeRaidConfig();
  return buildFreeRaidState({
    dateKey: now.slice(0, 10),
    userId: 'a',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts,
    usersMap: USERS,
    now: new Date(ms(now)),
  });
};
const state = stateOf(POSTS, '2027-01-04T12:00:00');
const recap = buildRecap(state);

describe('レイドの振り返り', () => {
  it('最後まで進めた人ごとの点、回数、種目の内訳が、記録の画面の数字と同じになる', () => {
    expect(recap.events).toHaveLength(POSTS.length);
    const points = recapRows(recap, recap.events.length, 'pt', null);
    const reps = recapRows(recap, recap.events.length, 'reps', null);
    state.members.forEach((m) => {
      const p = points.find((r) => r.member.userId === m.userId)!;
      const r = reps.find((x) => x.member.userId === m.userId)!;
      expect(p.total).toBe(m.points);
      const sums = recapSums(recapPicked(recap, { userId: m.userId, day: null }));
      expect(sums).toEqual({ reps: m.reps, points: m.slotPoints });
      FREE_RAID_SLOTS.forEach(({ id }) => {
        expect(r.days.reduce((s, d) => s + d[id], 0)).toBe(m.reps[id]);
      });
      expect(p.order).toBe(state.members.indexOf(m));
    });
    state.days.forEach((d, i) => {
      const sum = points.reduce((s, r) => s + cellTotal(r.days[i]), 0);
      expect(Math.abs(sum - d.points)).toBeLessThan(0.01);
    });
  });

  it('同時に投稿した複数セットは1回にまとめ、回数は全部足す', () => {
    const at = new Date(ms('2026-12-27T08:00:00'));
    const sets = [20, 15, 10].map((value) => ({ userId: 'b', exerciseType: 'squat', value, date: at }));
    const r = buildRecap(stateOf(sets, '2026-12-27T09:00:00'));
    expect(r.events.map((e) => [e.reps, e.day, recapClock(e.ms)])).toEqual([[45, 1, '08:00']]);
  });

  it('再生の位置と時刻は行き来でき、時刻は後戻りしない', () => {
    let last = 0;
    for (let p = 0; p <= recap.length; p += recap.length / 500) {
      const at = recapTimeAt(recap, p);
      expect(at).toBeGreaterThanOrEqual(last);
      last = at;
    }
    expect(recapTimeAt(recap, 0)).toBe(recap.from);
    expect(recapTimeAt(recap, recap.length)).toBe(recap.to);
    const at = ms('2026-12-29T18:30:00');
    expect(Math.abs(recapTimeAt(recap, recapPlayAt(recap, at)) - at)).toBeLessThan(5);
  });

  it('最後の 24:00 は最終日、日付の変わり目は次の日になる', () => {
    const end = buildRecap(stateOf(POSTS, '2027-01-05T00:00:00'));
    expect(end.to).toBe(ms('2027-01-05T00:00:00'));
    expect(recapDayAt(end, end.to)).toBe(9);
    expect(recapDayAt(end, end.from)).toBe(0);
    expect(recapDayAt(end, ms('2026-12-28T00:00:00'))).toBe(2);
    expect(recapDayAt(end, ms('2026-12-27T23:59:59'))).toBe(1);
  });

  it('倒した瞬間で止まり、体力は画面の記録と同じ所を通る', () => {
    const [kill] = state.kills;
    expect(kill).toBeTruthy();
    const play = recapPlayAt(recap, kill.at);
    expect(recapTimeAt(recap, play + 900)).toBe(kill.at);
    expect(recapBossAt(recap, kill.at)).toMatchObject({ round: 1, form: 0, hp: 0, kill });
    expect(recapBossAt(recap, recap.from)).toMatchObject({ round: 1, hp: 10000, goal: 10000 });
    const end = recapBossAt(recap, recap.to);
    expect(end.round).toBe(state.round);
    expect(end.goal).toBe(state.goal);
    expect(Math.abs(end.hp - state.remaining)).toBeLessThan(0.01);
  });

  it('種目でしぼると、その種目だけを数えて棒の上端も合わせる', () => {
    const rows = recapRows(recap, recap.events.length, 'reps', 'pullup');
    rows.forEach((r) => r.days.forEach((d) => expect(cellTotal(d)).toBe(d.pullup)));
    const peak = recapPeak(recap, 'reps', 'pullup');
    expect(Math.max(...rows.flatMap((r) => r.days.map(cellTotal)))).toBe(peak);
  });

  it('人と日を選ぶと、その範囲の攻撃だけになる', () => {
    const at = ms('2026-12-28T00:00:00');
    expect(recapCount(recap, at)).toBe(recap.events.filter((e) => e.ms <= at).length);
    const some = recapPicked(recap, { userId: 'b', day: 2 });
    expect(some.length).toBeGreaterThan(0);
    expect(some.every((e) => e.userId === 'b' && e.day === 2)).toBe(true);
    expect(cellTotal(recapSums(some).reps)).toBe(some.reduce((s, e) => s + e.reps, 0));
  });

  it('まだだれも攻撃していなくても作れる', () => {
    const empty = buildRecap(stateOf([], '2026-12-26T07:00:00'));
    expect(empty.members).toEqual([]);
    expect(recapPeak(empty, 'pt', null)).toBe(1);
    expect(recapBossAt(empty, recapTimeAt(empty, empty.length)).hp).toBe(10000);
  });

  it('最終形態を倒すまでは開かず、倒したら開く。倒せなければ 1/4 の 24:00 に開く', () => {
    const kill = (round: FreeRaidRound) => ({ round, at: 0, finisher: 'みかん', goal: 1 });
    const before = ms('2027-01-04T10:00:00');
    expect(isRecapOpen(undefined, before)).toBe(false);
    expect(isRecapOpen([kill(1), kill(2), kill(3)], before)).toBe(false);
    expect(isRecapOpen([kill(1), kill(2), kill(3), kill(4)], before)).toBe(true);
    expect(isRecapOpen([kill(1)], ms('2027-01-04T23:59:59'))).toBe(false);
    expect(isRecapOpen([kill(1)], ms('2027-01-05T00:00:00'))).toBe(true);
    // 終わった後のホームは、結果をまだ読んでいなくても出す
    expect(isRecapOnHome(undefined, ms('2027-01-05T00:00:00'))).toBe(true);
    expect(isRecapOnHome(undefined, ms('2027-01-10T23:59:00'))).toBe(true);
    expect(isRecapOnHome([kill(4)], ms('2027-01-11T00:00:00'))).toBe(false);
  });

  it('実際に最終形態まで倒した記録で開き、倒した瞬間まで再生できる', () => {
    // 次の形態の体力はそれまでの勢いで決まるので、後の日ほど多くする
    const many = POSTS.map((p, i) => ({ ...p, value: p.value * (i < 72 ? 2 : 40) }));
    const done = stateOf(many, '2027-01-04T12:00:00');
    const last = done.kills.find((k) => k.round === 4);
    expect(!!last).toBe(true);
    expect(isRecapOpen(done.kills, done.asOf)).toBe(true);
    const upTo = many.filter((p) => p.date.getTime() < (last?.at ?? 0));
    expect(isRecapOpen(stateOf(upTo, '2027-01-04T12:00:00').kills, 0)).toBe(false);
    const r = buildRecap(done);
    done.kills.forEach((k) => expect(r.from <= k.at && k.at <= r.to).toBe(true));
    expect(recapBossAt(r, (last?.at ?? 0) + 1).hp).toBe(0);
  });
});
