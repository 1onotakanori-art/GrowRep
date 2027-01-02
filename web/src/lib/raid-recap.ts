// =====================================================================
// 年末年始レイドの振り返り（動くグラフ）の計算（純粋関数）
//
// 材料は、レイドの画面がもう計算してある全部の攻撃（state.history）と体力の記録（state.hpLog）だけ。
// 点も体力も計算し直さないので、ほかの画面の数字とずれず、Firestore の読み取りも増えない。
//
// 再生の時計は一定の速さでは進めない。攻撃の多い時間はゆっくり、だれもいない夜は速く進め、
// ボスを倒した瞬間は少し止める。play は再生の中の時間（ミリ秒）、at は実際の時刻。
// =====================================================================
import {
  FREE_RAID_SLOTS,
  bossForm,
  freeRaidDateKeys,
  freeRaidEndAt,
  freeRaidStartAt,
  isLastRound,
  roundPoints,
  splitPoints,
  type FreeRaidAttack,
  type FreeRaidBossForm,
  type FreeRaidHpPoint,
  type FreeRaidKill,
  type FreeRaidRound,
  type FreeRaidSlotId,
  type FreeRaidState,
} from './free-raid';
import { getDailyBoundariesJST, getDailyDateKeyJST } from './daily-mission';

/** ホームに入口を出しておく最後の日 */
export const RAID_RECAP_HOME_UNTIL = '2027-01-10';

/** 最終形態を倒したら開く。倒せなければ、レイドが終わった時（1/4 の 24:00）に開く。 */
export const isRecapOpen = (kills: FreeRaidKill[] | undefined, now: number): boolean =>
  now >= freeRaidEndAt() || !!kills?.some((k) => isLastRound(k.round));
export const isRecapOnHome = (kills: FreeRaidKill[] | undefined, now: number): boolean =>
  isRecapOpen(kills, now) && getDailyDateKeyJST(new Date(now)) <= RAID_RECAP_HOME_UNTIL;

/** URL に ?raidRecap=1 を付けると、開く前でも「記録」に入口が出る（本物の数字を先に確かめる用） */
export const isRecapPeek = (): boolean =>
  new URLSearchParams(window.location.search).get('raidRecap') === '1';

const HOUR_MS = 60 * 60 * 1000;
/** 倒した瞬間に止める長さと、それ以外の再生の長さ（1倍速） */
export const RECAP_KILL_MS = 1800;
export const RECAP_PLAY_MS = 42000;
/** だれも攻撃していない1時間の長さ。攻撃1回ぶんを1とする */
const QUIET_HOUR = 0.3;

/** 棒の長さの単位。点はボスへのダメージ、回数は種目の違う回数をそのまま足したもの */
export type RecapUnit = 'pt' | 'reps';

export interface RecapMember {
  userId: string;
  userName: string;
  isMe: boolean;
}
export interface RecapEvent extends FreeRaidAttack {
  ms: number;
  /** 期間の何日目か（0始まり） */
  day: number;
}
interface RecapStep {
  play: [number, number];
  at: [number, number];
}
export interface Recap {
  keys: string[];
  /** 横軸の両端（初日 0:00 と最終日 24:00）と、再生する範囲 */
  axis: [number, number];
  from: number;
  to: number;
  members: RecapMember[];
  events: RecapEvent[];
  kills: FreeRaidKill[];
  hpLog: FreeRaidHpPoint[];
  round: FreeRaidRound;
  goal: number;
  steps: RecapStep[];
  /** 1倍速で再生し終わるまでの長さ（ミリ秒） */
  length: number;
}

export function buildRecap(state: FreeRaidState): Recap {
  const keys = freeRaidDateKeys();
  const axis: [number, number] = [
    getDailyBoundariesJST(keys[0]).start.getTime(),
    getDailyBoundariesJST(keys[keys.length - 1]).end.getTime(),
  ];
  const events = state.history.map((a) => ({
    ...a,
    ms: a.at.getTime(),
    day: keys.indexOf(getDailyDateKeyJST(a.at)),
  }));
  const from = freeRaidStartAt().getTime();
  // 端末の時計が遅れていても、最後の攻撃まで再生する
  const to = Math.min(axis[1], Math.max(from + HOUR_MS, state.asOf, events[events.length - 1]?.ms ?? 0));
  const joined = new Set(events.map((e) => e.userId));
  const steps = buildSteps(from, to, events, state.kills);
  return {
    keys,
    axis,
    from,
    to,
    members: state.members
      .filter((m) => joined.has(m.userId))
      .map(({ userId, userName, isMe }) => ({ userId, userName, isMe })),
    events,
    kills: state.kills,
    hpLog: state.hpLog,
    round: state.round,
    goal: state.goal,
    steps,
    length: steps[steps.length - 1].play[1],
  };
}

function buildSteps(
  from: number,
  to: number,
  events: RecapEvent[],
  kills: FreeRaidKill[],
): RecapStep[] {
  const killAt = new Set(kills.map((k) => k.at).filter((at) => at > from && at <= to));
  const marks = new Set([from, to, ...killAt]);
  for (let t = from; t < to; t += HOUR_MS) marks.add(t);
  const edges = [...marks].sort((a, b) => a - b);
  const spans = edges.slice(1).map((end, i) => {
    const start = edges[i];
    const hits = events.filter((e) => e.ms > start && e.ms <= end).length;
    return { start, end, weight: (QUIET_HOUR * (end - start)) / HOUR_MS + hits };
  });
  const total = spans.reduce((sum, s) => sum + s.weight, 0);
  const steps: RecapStep[] = [];
  let play = 0;
  const push = (ms: number, at: [number, number]) => {
    steps.push({ play: [play, play + ms], at });
    play += ms;
  };
  spans.forEach((s) => {
    push((s.weight / total) * RECAP_PLAY_MS, [s.start, s.end]);
    if (killAt.has(s.end)) push(RECAP_KILL_MS, [s.end, s.end]);
  });
  return steps;
}

/** 再生の位置から、実際の時刻。 */
export function recapTimeAt(recap: Recap, play: number): number {
  if (play >= recap.length) return recap.to;
  const step = recap.steps.find((s) => play < s.play[1]) ?? recap.steps[recap.steps.length - 1];
  const span = step.play[1] - step.play[0];
  const p = span > 0 ? Math.max(0, play - step.play[0]) / span : 0;
  return step.at[0] + (step.at[1] - step.at[0]) * p;
}

/** 実際の時刻から、再生の位置。倒した時刻なら、止まっている場面の初めになる。 */
export function recapPlayAt(recap: Recap, at: number): number {
  if (at >= recap.to) return recap.length;
  const step = recap.steps.find((s) => at <= s.at[1]) ?? recap.steps[recap.steps.length - 1];
  const span = step.at[1] - step.at[0];
  const p = span > 0 ? Math.max(0, at - step.at[0]) / span : 0;
  return step.play[0] + (step.play[1] - step.play[0]) * p;
}

/** その時刻が何日目か（0始まり）。最後の 24:00 は、翌日ではなく最終日に入れる */
export const recapDayAt = (recap: Recap, at: number): number =>
  Math.min(recap.keys.length - 1, Math.max(0, Math.floor((at - recap.axis[0]) / (24 * HOUR_MS))));

/** その時刻までに終わった攻撃の数。 */
export function recapCount(recap: Recap, at: number): number {
  let lo = 0;
  let hi = recap.events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (recap.events[mid].ms <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export const recapValue = (e: RecapEvent, unit: RecapUnit): number =>
  unit === 'pt' ? e.points : e.reps;

export type RecapCell = Record<FreeRaidSlotId, number>;
const emptyCell = (): RecapCell => ({ pushup: 0, dips: 0, pullup: 0, kneeroll: 0, squat: 0 });
export const cellTotal = (cell: RecapCell): number =>
  FREE_RAID_SLOTS.reduce((sum, s) => sum + cell[s.id], 0);

export interface RecapRow {
  member: RecapMember;
  total: number;
  /** 順位（0始まりの並び順。同点は元の並びのまま） */
  order: number;
  /** 日ごと、種目ごと */
  days: RecapCell[];
}

/** 最初から count 回ぶんの攻撃を、人、日、種目ごとに足す。slot を渡すと、その種目だけ。 */
export function recapRows(
  recap: Recap,
  count: number,
  unit: RecapUnit,
  slot: FreeRaidSlotId | null,
): RecapRow[] {
  const rows: RecapRow[] = recap.members.map((member) => ({
    member,
    total: 0,
    order: 0,
    days: recap.keys.map(emptyCell),
  }));
  const byUser = new Map(rows.map((r) => [r.member.userId, r]));
  recap.events.slice(0, count).forEach((e) => {
    if (slot && e.slotId !== slot) return;
    const row = byUser.get(e.userId);
    if (!row) return;
    const v = recapValue(e, unit);
    row.total += v;
    row.days[e.day][e.slotId] += v;
  });
  // 「記録」の画面と同じ丸め方にそろえる
  rows.forEach((r) => {
    r.total = roundPoints(r.total);
  });
  [...rows].sort((a, b) => b.total - a.total).forEach((r, i) => {
    r.order = i;
  });
  return rows;
}

/** 棒の上端にあたる値。最後までの最大でそろえ、再生の途中で縮尺を変えない。 */
export function recapPeak(recap: Recap, unit: RecapUnit, slot: FreeRaidSlotId | null): number {
  const rows = recapRows(recap, recap.events.length, unit, slot);
  return Math.max(1, ...rows.flatMap((r) => r.days.map(cellTotal)));
}

export interface RecapBoss {
  round: FreeRaidRound;
  form: FreeRaidBossForm;
  hp: number;
  goal: number;
  /** ちょうど倒した時刻なら、その記録 */
  kill: FreeRaidKill | null;
}

/** その時刻のボス。体力の記録の間は、超回復でまっすぐ戻ったものとして結ぶ。 */
export function recapBossAt(recap: Recap, at: number): RecapBoss {
  const kill = recap.kills.find((k) => k.at === at);
  if (kill) return { round: kill.round, form: 0, hp: 0, goal: kill.goal, kill };
  const log = recap.hpLog;
  let i = 0;
  while (i + 1 < log.length && log[i + 1].at <= at) i += 1;
  const round = log.slice(0, i + 1).reduce<FreeRaidRound>((r, p) => p.born ?? r, 1);
  const goal = recap.kills.find((k) => k.round === round)?.goal ?? recap.goal;
  const next = log[i + 1];
  const p = next && next.at > log[i].at ? (at - log[i].at) / (next.at - log[i].at) : 0;
  const hp = Math.max(0, log[i].hp + (next ? (next.hp - log[i].hp) * Math.max(0, p) : 0));
  return { round, form: bossForm(hp, goal, round), hp, goal, kill: null };
}

/** 詳しく見る範囲。null はみんな、または全期間 */
export interface RecapPick {
  userId: string | null;
  day: number | null;
}

/** 選んだ人と日の攻撃（古い順）。 */
export const recapPicked = (recap: Recap, { userId, day }: RecapPick): RecapEvent[] =>
  recap.events.filter(
    (e) => (userId === null || e.userId === userId) && (day === null || e.day === day),
  );

/** 種目ごとの回数と点。点は「記録」の画面と同じく、足すと合計の表示と合うようにそろえる */
export function recapSums(events: RecapEvent[]): { reps: RecapCell; points: RecapCell } {
  const reps = emptyCell();
  const points = emptyCell();
  events.forEach((e) => {
    reps[e.slotId] += e.reps;
    points[e.slotId] += e.points;
  });
  return { reps, points: splitPoints(points, roundPoints(cellTotal(points))) };
}

/** 時刻の表示（21:34）。 */
export const recapClock = (ms: number): string =>
  new Date(ms + 9 * HOUR_MS).toISOString().slice(11, 16);
