// =====================================================================
// 年末年始レイド（好きな種目で戦う通算レイド）の設定・集計（純粋関数）
//
// 夏のレイド（raid-mode.ts）は「1日1種目・回数の単純合計」だったが、
// こちらは期間中ずっと5種目から好きなものを選べる。1回あたりのポイントは
//   種目倍率 × 個人倍率
// で決まり、期間ぶんの全員の合計で1体のボスを削る。バトルのルールは6つ。
//   弱点   … 日替わりの1種目だけ、その日は 1.2 倍
//   連鎖攻撃 … 決まった時間のうちに3人以上が攻撃したら、その攻撃のダメージが 1.1 倍
//              （切り替える時刻までは前のルール「総攻撃」＝その日に3人以上なら全員 1.1 倍）
//   超回復 … ボスの体力は時間とともに少しずつ戻る（最大体力まで。倒したら止まる）。姿が進むほど速い
//   反撃   … ボスの姿が変わるたびに1回だけ、その日の終わりまで全員のダメージが下がる。差し入れで防げる
//   アイテム … コインのガチャで出る。使った時刻より後の攻撃だけに効く（raid-items.ts）
//   リキャスト … 同じ種目をやるほど、その人のその種目の倍率が下がり、時間で戻る
//   大きな超回復 … 第三形態は、残り4分の1になると1回だけ、1時間かけて最大体力の4分の1を取り戻す。
//              最終形態は、予定より早く半分・4分の1を切ったときだけ、予定の体力に向けて取り戻す
//   形態   … 倒すと次の形態が出てくる（第二→第三→最終）。体力は、残り日数とそれまでの勢いから決まる
// 体力は保存しない。投稿の時刻と現在時刻から毎回計算するので、どの端末でも同じになる。
//
// 個人倍率はメンバーごとの記録から決めた値で、Firestore の
// settings_free/free_raid に置く（公開リポジトリに載せない）。
// 書き込みは analytics/set-free-raid.js。載っていない人・種目は 1.0。
// ⚠️ 旧版 app.js には移植していない。期間中は新しいアプリへの案内だけを出す。
// =====================================================================
import {
  getDailyBoundariesJST,
  getDailyDateKeyJST,
  isDailyActiveUser,
} from './daily-mission';
import {
  RAID_GACHA_COST,
  RAID_SLEEP_BONUS,
  cheatAt,
  emptyRaidItems,
  itemBonus,
  itemClock,
  massagedBetween,
  sleepOn,
  snackOn,
  type RaidCheat,
  type RaidItemsData,
  type RaidMemberItems,
} from './raid-items';
import type { FreeExerciseMap } from './types';

export const FREE_RAID_LABEL = '年末年始レイド';
/** 期間（JST 日付キー、両端を含む） */
export const FREE_RAID_START_DATE_KEY = '2026-12-26';
/** 初日だけは朝のこの時刻（JST）から。それまでの投稿は点に入らず、超回復も始まらない */
export const FREE_RAID_START_HOUR = 7;
export const FREE_RAID_END_DATE_KEY = '2027-01-04';
export const FREE_RAID_BOSS_NAME = 'マッスル鏡餅';
/** ボスの最大体力（ポイント）。free_raid.goal があればそちらを使う */
export const FREE_RAID_DEFAULT_GOAL = 10000;
/** 弱点の種目に掛ける倍率 */
export const FREE_RAID_WEAK_BONUS = 1.2;
/**
 * 連鎖攻撃。この時間（分）のうちに、この人数以上が攻撃したら、その攻撃すべてに倍率を掛ける。
 * 先に攻撃した人のぶんも、人数がそろった時点でさかのぼって増える。
 */
export const FREE_RAID_CHAIN_MINUTES = 180;
export const FREE_RAID_CHAIN_MEMBERS = 3;
export const FREE_RAID_CHAIN_BONUS = 1.1;
/** この時刻（JST）の攻撃から連鎖攻撃。それより前の攻撃は総攻撃のままで、付いた点を変えない */
export const FREE_RAID_CHAIN_FROM = '2026-12-27T09:15:00+09:00';
/** 前のルールの総攻撃になる人数と、その日の全員のダメージに掛ける倍率 */
export const FREE_RAID_RALLY_MEMBERS = 3;
export const FREE_RAID_RALLY_BONUS = 1.1;
/** 超回復で1時間に戻る体力。free_raid.regen があれば、その時刻からそちらに替わる */
export const FREE_RAID_REGEN_PER_HOUR = 5;
const REGEN_MAX = 1000;
/**
 * ボスの姿（1〜5）ごとの、超回復の速さの倍率。1時間 5pt が基準なら 5→6→7→8→9pt。
 * 早く削るほど少し強く戻る。上げすぎるとやる気が落ちるので、1段ずつにしておく。
 * 全体を強め・弱めたいときは free_raid.regen の基準を変える（どの姿でも同じ割合で変わる）。
 */
export const FREE_RAID_STAGE_REGEN = [1, 1.2, 1.4, 1.6, 1.8];
/** 反撃を受けている間の、全員のダメージの倍率 */
export const FREE_RAID_COUNTER_RATE = 0.9;
/** この時刻（JST）から、姿ごとの超回復と反撃。それより前の体力と点は変えない */
export const FREE_RAID_STAGE_FROM = '2026-12-27T15:50:00+09:00';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/**
 * 第二形態。最初のボスを倒すと出てくる。余ったダメージは持ち越さない。
 * この時刻（JST）より前に倒していたら、この時刻に出てくる（それまでの攻撃の点は残り、体力には響かない）。
 */
export const FREE_RAID_SECOND_FROM = '2026-12-31T13:30:00+09:00';
export const FREE_RAID_SECOND_NAME = '真・鏡餅';
/**
 * 第二形態の体力は「最初のボスを1日に削った量 × 残り日数」のこの割合。
 * それまでと同じ勢いなら最終日の昼ごろ、1〜2割落ちてもだいたい倒しきれる強さ。
 */
export const FREE_RAID_SECOND_RATIO = 0.6;
const LATER_GOAL_MIN = 300;
const LATER_GOAL_MAX = 6000;
/**
 * 第二形態の体力を決めるときの「終わり」。出てきたときは 1/3 の終わりまでの予定だった。
 * 期間を延ばしても、もう戦っている第二形態の体力を後から変えないように固定する。
 */
const SECOND_GOAL_END = Date.parse('2027-01-04T00:00:00+09:00');
/**
 * 第三形態。第二形態を倒すと出てくる。この時刻（JST）より前に倒していたら、この時刻に出てくる。
 * それまでの攻撃は点とコインに入り、体力には響かない。
 */
export const FREE_RAID_THIRD_FROM = '2027-01-01T12:20:00+09:00';
/**
 * 残り4分の1からの超回復が始まる時刻（JST）。遊んでいる途中で足したので、これより前の体力は変えない。
 * この時刻にもう4分の1を切っていたら、この時刻から回復する。もう倒していたら何も起きない。
 */
export const FREE_RAID_SURGE_FROM = '2027-01-01T17:00:00+09:00';
/** 最終形態の大きな超回復が始まる時刻（JST）。これも途中で足したので、これより前の体力は変えない */
export const FREE_RAID_FINAL_SURGE_FROM = '2027-01-02T12:00:00+09:00';
/** 第三形態と最終形態の体力は、倒す直前のこの時間に削った勢いから決める */
const PACE_MS = 3 * DAY_MS;

/** 1 は最初のボス、2 は第二形態、3 は第三形態、4 は最終形態 */
export type FreeRaidRound = 1 | 2 | 3 | 4;

/** 第二形態より後のボスの決まり。 */
export interface FreeRaidLaterBoss {
  name: string;
  /** 「第二形態」などの呼び名 */
  label: string;
  /** 体力の割合がこれ以下になるたびに、姿が変わって1回だけ反撃する */
  edges: number[];
  /** その反撃を受けている間の、全員のダメージの倍率（重なったら、いちばん強いもの） */
  counterRates: number[];
  /** 超回復の速さの倍率。姿が変わる前から順に（基準が1時間 5pt なら 2 は 10pt） */
  regen: number[];
  /** 差し入れで防げる反撃の割合（1 なら全部、0.5 なら半分） */
  snackBlock: number;
  /** 体力は「1日に削った量 × 残り日数」のこの割合 */
  ratio: number;
  /** この時刻（JST）に倒れるつもりで体力を決める。無ければ、期間の終わりまでの日数を使う */
  due?: string;
  /** 体力の上限。無ければ LATER_GOAL_MAX */
  max?: number;
  /**
   * 体力の割合が edges のそれぞれ以下になると1回ずつ、hours 時間かけて最大体力の heal 倍を取り戻す。
   * planned なら、出てきた時刻の満タンから due の 0 までまっすぐ減る「予定の体力」より少ないときだけ、
   * 予定に届くぶんまで（1回につき heal 倍まで）にする。遅れているときは回復しない。
   */
  surge?: { edges: number[]; heal: number; hours: number; planned?: boolean };
}
/** 形態が進むほど、反撃と超回復が少しずつ強くなる */
export const FREE_RAID_LATER_BOSSES: Record<Exclude<FreeRaidRound, 1>, FreeRaidLaterBoss> = {
  2: {
    name: FREE_RAID_SECOND_NAME,
    label: '第二形態',
    edges: [0.5],
    counterRates: [FREE_RAID_COUNTER_RATE],
    regen: [2, 2],
    snackBlock: 1,
    ratio: FREE_RAID_SECOND_RATIO,
  },
  3: {
    name: '鋼・鏡餅',
    label: '第三形態',
    edges: [0.5],
    counterRates: [0.9],
    regen: [2, 2.4],
    snackBlock: 0.5,
    ratio: 0.25,
    surge: { edges: [0.25], heal: 0.25, hours: 1 },
  },
  4: {
    name: '極・鏡餅',
    label: '最終形態',
    edges: [0.5, 0.25],
    counterRates: [0.85, 0.8],
    regen: [2.8, 3, 3.2],
    snackBlock: 0.5,
    // 勢いがそのまま続けば、反撃と超回復のぶんも入れて、1/4の昼ごろに倒れる（本番の計算での試算）
    ratio: 0.85,
    due: '2027-01-04T12:00:00+09:00',
    max: 12000,
    surge: { edges: [0.5, 0.25], heal: 0.25, hours: 1, planned: true },
  },
};
export const laterBossOf = (round: FreeRaidRound): FreeRaidLaterBoss | null =>
  round === 1 ? null : FREE_RAID_LATER_BOSSES[round];
/** 最後のボスか。これを倒すと完全討伐 */
export const isLastRound = (round: FreeRaidRound): boolean => round === 4;
/**
 * リキャスト。種目倍率を掛けた 100pt ぶん（スクワット100回、腕立て50回など）で 0.1 下がり、
 * 4時間で 0.1 戻る。0.7 より下には下がらず、下がりきっても12時間で元どおり。
 */
export const FREE_RAID_RECAST_POINTS = 100;
export const FREE_RAID_RECAST_DROP = 0.1;
export const FREE_RAID_RECAST_HOURS = 4;
export const FREE_RAID_RECAST_FLOOR = 0.7;
/** この時刻（JST）からの投稿に効く。それより前の投稿は点も変わらず、回数にも数えない */
export const FREE_RAID_RECAST_FROM = '2026-12-26T09:30:00+09:00';
/** コイン: その日最初に開くと1枚、1回でも記録すると1枚、決まった種目数以上やるともう1枚 */
export const FREE_RAID_COIN_LOGIN = 1;
export const FREE_RAID_COIN_DAY = 1;
export const FREE_RAID_COIN_KINDS = 1;
/** ガチャの解禁記念。この日のログインボーナスだけ、上乗せで配る */
export const FREE_RAID_COIN_GIFT = { dateKey: '2026-12-28', coins: 10 };
/**
 * 討伐ボーナス。その形態を倒すと、攻撃していない人も含めて全員が1回だけもらえる枚数。
 * 倒した記録から毎回数えるので、あとから枚数を決めても、もう倒していれば付く。
 */
export const FREE_RAID_COIN_KILL: Partial<Record<FreeRaidRound, number>> = { 2: 10, 3: 20 };
/** もう1枚もらえる、1日の種目数。画面の文もこの数に合わせて変わる */
export const FREE_RAID_COIN_KINDS_GOAL = 3;

/** その日のログインボーナスの枚数（記念のぶんも含む）。 */
export const loginCoins = (dateKey: string): number =>
  FREE_RAID_COIN_LOGIN +
  (dateKey === FREE_RAID_COIN_GIFT.dateKey ? FREE_RAID_COIN_GIFT.coins : 0);

/** 設定の置き場所（settings_free/）。analytics/set-free-raid.js と同じ名前にする */
export const FREE_RAID_CONFIG_DOC = 'free_raid';

export type FreeRaidSlotId = 'pushup' | 'dips' | 'pullup' | 'kneeroll' | 'squat';

export interface FreeRaidSlot {
  id: FreeRaidSlotId;
  /** 画面に出す短い名前 */
  label: string;
  /** コマンドの狭い枠に出す、さらに短い名前（5文字まで） */
  command: string;
  part: string;
  /** 種目倍率（1回あたりの基本ポイント）。使うときは slotMultiplier で、その時刻の値を取る */
  multiplier: number;
  /** 期間の途中で変えたとき、until より前の攻撃に使う値（付いた点を動かさない） */
  before?: { until: number; multiplier: number };
  /** 対象の登録種目の名前。完全一致で、先に書いたものを優先する */
  exerciseNames: string[];
}

export const FREE_RAID_SLOTS: FreeRaidSlot[] = [
  {
    id: 'pushup',
    label: '腕立て伏せ',
    command: '腕立て',
    part: '胸',
    multiplier: 2,
    exerciseNames: ['プッシュアップ(レイド)', 'プッシュアップ'],
  },
  {
    id: 'dips',
    label: 'ディップス',
    command: 'ディップス',
    part: '肩',
    multiplier: 2.5,
    exerciseNames: ['ディップス(レイド)', 'ディップス①'],
  },
  {
    id: 'pullup',
    label: '懸垂',
    command: '懸垂',
    part: '背中',
    multiplier: 4,
    before: { until: Date.parse('2026-12-28T00:00:00+09:00'), multiplier: 3 },
    exerciseNames: ['懸垂(レイド)', '懸垂'],
  },
  {
    id: 'kneeroll',
    label: '膝コロ',
    command: '膝コロ',
    part: '腹',
    multiplier: 2,
    exerciseNames: ['膝コロ(レイド)', '膝コロ'],
  },
  {
    id: 'squat',
    label: 'スクワット',
    command: 'スクワット',
    part: '脚',
    multiplier: 1,
    exerciseNames: ['スクワット(レイド)', 'スクワット'],
  },
];

/** 個人倍率として受け付ける範囲。打ち間違いで点が壊れないようにする */
export const FREE_RAID_PERSONAL_MIN = 0.5;
export const FREE_RAID_PERSONAL_MAX = 2;
const GOAL_MAX = 1000000;

/** 超回復の速さの段階。from（ミリ秒）から次の段階まで、1時間に perHour ずつ戻る */
export interface FreeRaidRegenStep {
  from: number;
  perHour: number;
}

export interface FreeRaidConfig {
  goal: number;
  /** 時刻順。空なら期間中ずっと FREE_RAID_REGEN_PER_HOUR */
  regen: FreeRaidRegenStep[];
  /** 種目を明示指定した枠だけ入る（slot → 種目キー） */
  exercises: Partial<Record<FreeRaidSlotId, string>>;
  /** userId → slot → 個人倍率 */
  personal: Record<string, Partial<Record<FreeRaidSlotId, number>>>;
  /** リキャストが効き始める時刻（ミリ秒）。null なら使わない */
  recastFrom: number | null;
  /** 連鎖攻撃に替わる時刻（ミリ秒）と、つながる時間（分） */
  chainFrom: number;
  chainMinutes: number;
  /** 姿ごとの超回復と反撃が始まる時刻（ミリ秒） */
  stageFrom: number;
  /** 第二形態が出てくるようになる時刻（ミリ秒） */
  secondFrom: number;
  /** 第三形態が出てくるようになる時刻（ミリ秒） */
  thirdFrom: number;
  /** 残り4分の1からの超回復が始まる時刻（ミリ秒） */
  surgeFrom: number;
  /** 最終形態の大きな超回復が始まる時刻（ミリ秒） */
  finalSurgeFrom: number;
}

export function defaultFreeRaidConfig(): FreeRaidConfig {
  return {
    goal: FREE_RAID_DEFAULT_GOAL,
    regen: [],
    exercises: {},
    personal: {},
    recastFrom: Date.parse(FREE_RAID_RECAST_FROM),
    chainFrom: Date.parse(FREE_RAID_CHAIN_FROM),
    chainMinutes: FREE_RAID_CHAIN_MINUTES,
    stageFrom: Date.parse(FREE_RAID_STAGE_FROM),
    secondFrom: Date.parse(FREE_RAID_SECOND_FROM),
    thirdFrom: Date.parse(FREE_RAID_THIRD_FROM),
    surgeFrom: Date.parse(FREE_RAID_SURGE_FROM),
    finalSurgeFrom: Date.parse(FREE_RAID_FINAL_SURGE_FROM),
  };
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

/** Firestore の値を信用できる形に整える。おかしな値は落として既定に戻す。 */
export function sanitizeFreeRaidConfig(raw: unknown): FreeRaidConfig {
  const out = defaultFreeRaidConfig();
  const data = asRecord(raw);
  const goal = Math.round(Number(data.goal));
  if (Number.isFinite(goal) && goal >= 1 && goal <= GOAL_MAX) out.goal = goal;

  if (Array.isArray(data.regen)) {
    out.regen = data.regen
      .map((step) => {
        const { from, perHour } = asRecord(step);
        return { from: Date.parse(String(from)), perHour: Number(perHour) };
      })
      .filter((s) => Number.isFinite(s.from) && s.perHour >= 0 && s.perHour <= REGEN_MAX)
      .sort((a, b) => a.from - b.from);
  }

  const exercises = asRecord(data.exercises);
  const personal = asRecord(data.personal);
  FREE_RAID_SLOTS.forEach(({ id }) => {
    const key = exercises[id];
    if (typeof key === 'string' && key) out.exercises[id] = key;
  });
  Object.entries(personal).forEach(([uid, row]) => {
    const src = asRecord(row);
    const mine: Partial<Record<FreeRaidSlotId, number>> = {};
    FREE_RAID_SLOTS.forEach(({ id }) => {
      const m = src[id];
      if (
        typeof m === 'number' &&
        m >= FREE_RAID_PERSONAL_MIN &&
        m <= FREE_RAID_PERSONAL_MAX
      ) {
        mine[id] = m;
      }
    });
    out.personal[uid] = mine;
  });
  return out;
}

/** その日が開催期間か。 */
export function isFreeRaidDay(dateKey: string): boolean {
  return dateKey >= FREE_RAID_START_DATE_KEY && dateKey <= FREE_RAID_END_DATE_KEY;
}

/** 開始時刻（12/26 7:00 JST）。 */
export function freeRaidStartAt(): Date {
  const day = getDailyBoundariesJST(FREE_RAID_START_DATE_KEY).start.getTime();
  return new Date(day + FREE_RAID_START_HOUR * HOUR_MS);
}

/** 終了時刻（1/4 24:00 JST）。 */
export function freeRaidEndAt(): number {
  return getDailyBoundariesJST(FREE_RAID_END_DATE_KEY).end.getTime();
}

/** その時刻の投稿が点になるか。初日は 7:00 から、最終日は 24:00 まで。 */
export function isFreeRaidOpen(at: Date): boolean {
  return at >= freeRaidStartAt() && isFreeRaidDay(getDailyDateKeyJST(at));
}

/** その時刻の超回復の基準の速さ（1時間あたり。姿ごとの倍率は掛けない）。 */
export function regenPerHourAt(steps: FreeRaidRegenStep[], at: number): number {
  return steps.reduce(
    (rate, s) => (s.from <= at ? s.perHour : rate),
    FREE_RAID_REGEN_PER_HOUR,
  );
}

/** 姿が替わる体力の割合。これ以下になると 2・3・4・5 番目の姿になる */
const FORM_EDGES = [0.8, 0.6, 0.4, 0.2];

/** 大きな超回復。from から until まで、ふだんの超回復に perHour を足す */
export interface FreeRaidSurge {
  from: number;
  until: number;
  perHour: number;
  /** もう使った境目の数。同じ境目では、もう起きない */
  used: number;
}

interface RegenRule {
  round: FreeRaidRound;
  steps: FreeRaidRegenStep[];
  goal: number;
  stageFrom: number;
  surgeFrom: number;
  /** そのボスが出てきた時刻（最初のボスなら null） */
  bornAt: number | null;
  /** いまのボスで最後に始まった（または終わった）大きな超回復 */
  surge: FreeRaidSurge | null;
}

/** 予定の体力。出てきた時刻の満タンから、倒れるつもりの時刻の 0 まで、まっすぐ減る。 */
function plannedHp({ round, goal, bornAt }: RegenRule, at: number): number {
  const due = Date.parse(laterBossOf(round)?.due ?? '');
  if (bornAt === null || !(due > bornAt)) return 0;
  return goal * Math.min(1, Math.max(0, (due - at) / (due - bornAt)));
}

/** 体力 hp が新しく境目を切っていれば、at から始まる大きな超回復。始まらなければ、これまでの記録のまま。 */
function surgeAfter(rule: RegenRule, at: number, hp: number): FreeRaidSurge | null {
  const { goal, surge, surgeFrom } = rule;
  const boss = laterBossOf(rule.round)?.surge;
  if (!boss || at < surgeFrom || hp <= 0) return surge;
  const before = surge?.used ?? 0;
  const used = boss.edges.filter((r) => hp <= goal * r).length;
  if (used <= before) return surge;
  // 前の回復の途中なら、残りを引き継いで、あわせて hours 時間で戻す
  const left = surge ? (Math.max(0, surge.until - at) / HOUR_MS) * surge.perHour : 0;
  const most = goal * boss.heal * (used - before);
  const heal = boss.planned
    ? Math.min(most, Math.max(0, plannedHp(rule, at) - hp - left))
    : most;
  // 予定より遅れていれば回復しない（境目は使ったことにする）
  if (heal <= 0 && surge) return { ...surge, used };
  return {
    from: at,
    until: heal > 0 ? at + boss.hours * HOUR_MS : at,
    perHour: (left + heal) / boss.hours,
    used,
  };
}

/** 体力 hp から上に戻っていくときの速さ。ちょうど境目にいるときは、戻った先の姿の速さにする。 */
function regenRate(
  { round, steps, goal, stageFrom, surge }: RegenRule,
  at: number,
  hp: number,
): number {
  const base = regenPerHourAt(steps, at);
  const boss = laterBossOf(round);
  if (boss) {
    const extra = surge && at >= surge.from && at < surge.until ? surge.perHour : 0;
    return base * boss.regen[boss.edges.filter((r) => hp < goal * r).length] + extra;
  }
  if (at < stageFrom) return base;
  return base * FREE_RAID_STAGE_REGEN[FORM_EDGES.filter((r) => hp < goal * r).length];
}

/** 開催期間の日付キー（昇順）。 */
export function freeRaidDateKeys(): string[] {
  const out: string[] = [];
  let key = FREE_RAID_START_DATE_KEY;
  while (key <= FREE_RAID_END_DATE_KEY) {
    out.push(key);
    // 翌日 0:00 JST ＝ その日の終わり
    key = getDailyDateKeyJST(getDailyBoundariesJST(key).end);
  }
  return out;
}

/** その日のボスの弱点。5種目を順番に回す（期間外は初日と同じ）。 */
export function weakSlotOf(dateKey: string): FreeRaidSlot {
  const i = Math.max(0, freeRaidDateKeys().indexOf(dateKey));
  return FREE_RAID_SLOTS[i % FREE_RAID_SLOTS.length];
}

/** 全角かっこ・空白の表記ゆれを吸収して名前を比べる。 */
function normalizeName(name: string): string {
  return (name || '').replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, '');
}

/**
 * 枠ごとの登録種目を引き当てる（slot → 種目キー）。
 * 明示指定があればそれ、無ければ名前の完全一致。部分一致は派生種目を
 * 拾ってしまうので使わない。見つからない枠は入らない。
 */
export function resolveFreeRaidExercises(
  freeExercises: FreeExerciseMap,
  config: FreeRaidConfig,
): Partial<Record<FreeRaidSlotId, string>> {
  const usable = Object.keys(freeExercises || {})
    .filter((k) => freeExercises[k] && !freeExercises[k].barbarian)
    .sort();
  const out: Partial<Record<FreeRaidSlotId, string>> = {};
  FREE_RAID_SLOTS.forEach((slot) => {
    const pinned = config.exercises[slot.id];
    if (pinned && usable.includes(pinned)) {
      out[slot.id] = pinned;
      return;
    }
    for (const name of slot.exerciseNames) {
      const hit = usable.find(
        (k) => normalizeName(freeExercises[k].name) === normalizeName(name),
      );
      if (hit) {
        out[slot.id] = hit;
        return;
      }
    }
  });
  return out;
}

export function personalMultiplier(
  config: FreeRaidConfig,
  userId: string,
  slotId: FreeRaidSlotId,
): number {
  return config.personal[userId]?.[slotId] ?? 1;
}

/** 浮動小数の誤差（2 × 0.9 × 10 = 18.000000000000004 など）を落とす。 */
export function roundPoints(points: number): number {
  return Math.round(points * 100) / 100;
}

/** その時刻の種目倍率。 */
export function slotMultiplier(slot: FreeRaidSlot, at: number): number {
  return slot.before && at < slot.before.until ? slot.before.multiplier : slot.multiplier;
}

/** その人のその種目の、その時刻の1回あたりのポイント。 */
export function pointsPerRep(
  config: FreeRaidConfig,
  userId: string,
  slot: FreeRaidSlot,
  at: number,
): number {
  return roundPoints(slotMultiplier(slot, at) * personalMultiplier(config, userId, slot.id));
}

/** 下がった量（0 が元どおり、0.3 が下がりきり）を、hours 時間ぶん戻す。 */
export function recoverRecast(down: number, hours: number): number {
  const back = (hours / FREE_RAID_RECAST_HOURS) * FREE_RAID_RECAST_DROP;
  return Math.max(0, down - Math.max(0, back));
}

/**
 * 下がった量 down から base ポイントぶん（種目倍率だけを掛けた値）やったときの、
 * 平均の倍率と、やり終えたあとの下がった量。
 * 1回ごとに少しずつ下がるものとして足し合わせるので、まとめて投稿しても
 * セットごとに投稿しても同じ点になる。
 */
export function applyRecast(
  down: number,
  base: number,
): { factor: number; down: number } {
  if (base <= 0) return { factor: 1 - down, down };
  const perPoint = FREE_RAID_RECAST_DROP / FREE_RAID_RECAST_POINTS;
  const max = 1 - FREE_RAID_RECAST_FLOOR;
  const sliding = Math.min(base, Math.max(0, max - down) / perPoint);
  const sum =
    sliding * (1 - down) -
    (perPoint * sliding * sliding) / 2 +
    (base - sliding) * FREE_RAID_RECAST_FLOOR;
  return { factor: sum / base, down: Math.min(max, down + base * perPoint) };
}

/** ポイントの表示（小数1桁まで、整数なら小数なし、3桁区切り）。 */
export function formatPoints(points: number): string {
  const [int, frac] = String(Math.round((Number(points) || 0) * 10) / 10).split('.');
  const head = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac ? `${head}.${frac}` : head;
}

/**
 * 種目ごとのポイントを 0.1pt 単位にそろえる。別々に四捨五入すると足した数が合計とずれるので、
 * いったん切り捨ててから、余りの大きい種目に 0.1 ずつ配って合計に合わせる。
 */
export function splitPoints(
  bySlot: Record<FreeRaidSlotId, number>,
  total: number,
): Record<FreeRaidSlotId, number> {
  const parts = FREE_RAID_SLOTS.map(({ id }) => {
    const raw = bySlot[id] * 10;
    const down = Math.floor(raw + 1e-6);
    return { id, down, rest: raw - down };
  });
  let left = Math.round(total * 10) - parts.reduce((s, p) => s + p.down, 0);
  const out = emptyReps();
  [...parts]
    .sort((a, b) => b.rest - a.rest)
    .forEach((p) => {
      const add = left > 0 && p.rest > 1e-6 ? 1 : 0;
      left -= add;
      out[p.id] = (p.down + add) / 10;
    });
  return out;
}

/** 1回あたりの点の表示（2.25 のような値を丸めずに出す）。 */
export function formatRate(rate: number): string {
  return String(roundPoints(rate));
}

export interface FreeRaidPost {
  userId: string;
  exerciseType: string;
  value: number;
  date: Date;
}

export interface FreeRaidMember {
  userId: string;
  userName: string;
  isMe: boolean;
  points: number;
  todayPoints: number;
  /** 全体に占める割合（0〜1） */
  share: number;
  /** 種目ごとの通算回数 */
  reps: Record<FreeRaidSlotId, number>;
  /** 種目ごとの通算ポイント。0.1pt 単位にそろえてあり、足すと画面に出す合計と同じになる */
  slotPoints: Record<FreeRaidSlotId, number>;
  /** 記録した日数 */
  activeDays: number;
  /** 種目ごとの個人倍率 */
  power: Record<FreeRaidSlotId, number>;
  /** 種目ごとのリキャストの倍率（1 が元どおり。asOf 時点） */
  recast: Record<FreeRaidSlotId, number>;
  /** 種目ごとの、いま効いているアイテムの倍率 */
  boost: Record<FreeRaidSlotId, number>;
  /** 早寝が効いて、今日の最初の攻撃を待っているか */
  slept: boolean;
  /** 付けている称号（raid-items.ts の RAID_TITLES の id） */
  title: string | null;
}

/** 体力の折れ線の頂点。同じ時刻の2点は攻撃、時刻の違う2点は超回復を表す。 */
export interface FreeRaidHpPoint {
  at: number;
  hp: number;
  /** 次の形態が出てきて、体力が満タンになった点（攻撃でも超回復でもない）。何番目の形態か */
  born?: FreeRaidRound;
}

/** 1日ぶんの体力の増減。 */
export interface FreeRaidHpDay {
  dateKey: string;
  /** 攻撃で減った体力と、超回復で戻った体力（満タンを超えるぶんは入らない） */
  damage: number;
  healed: number;
  /** その日の終わり（今日なら今）の体力 */
  hp: number;
}

export interface FreeRaidCoins {
  /** いま持っている枚数（もらった枚数 − ガチャに使った枚数） */
  total: number;
  earned: number;
  /** ログインボーナスを受け取った日（期間中のぶんだけ、重複なし） */
  loginDays: string[];
  loginDone: boolean;
  /** 今日の記録のぶんを、もうもらったか */
  todayDone: boolean;
  /** 今日やった種目の数と、種目数のぶんをもうもらったか */
  todayKinds: number;
  kindsDone: boolean;
  /** もらった討伐ボーナスの合計 */
  killBonus: number;
}

export interface FreeRaidSlotState {
  slot: FreeRaidSlot;
  /** 登録種目が見つからなければ null（選べない） */
  exerciseKey: string | null;
  personal: number;
  /** 今日の弱点か */
  weak: boolean;
  /** 自分の1回あたりのポイント（今日の弱点・総攻撃・リキャスト・アイテム込み。連鎖攻撃は入れない） */
  rate: number;
  /** リキャストの倍率（1 が元どおり）と、元どおりになる時刻 */
  recast: number;
  recastDoneAt: number | null;
  /** いま効いているアイテムの倍率 */
  boost: number;
  /** 自分の通算回数・全員の通算ポイント */
  myReps: number;
  teamPoints: number;
}

export interface FreeRaidDay {
  dateKey: string;
  day: number;
  points: number;
  /** 記録した人数と、総攻撃になったか（連鎖攻撃に替わる前の攻撃だけ） */
  raiders: number;
  rally: boolean;
  /** 連鎖した攻撃の数（まとめて投稿したセットは1回） */
  chained: number;
  /** ボスが反撃した回数 */
  counters: number;
  weak: FreeRaidSlot;
}

/** 戦闘記録の1行（同時に投稿した複数セットは1回の攻撃にまとめる）。 */
export interface FreeRaidAttack {
  id: string;
  userId: string;
  userName: string;
  isMe: boolean;
  slotId: FreeRaidSlotId;
  label: string;
  reps: number;
  points: number;
  weak: boolean;
  chain: boolean;
  /** チートデイの間の攻撃か（rest は0pt、boost は2倍） */
  cheat: RaidCheat['phase'] | null;
  at: Date;
}

/** 連鎖攻撃の判定に使う、最近の攻撃。 */
export interface FreeRaidRecentHit {
  userId: string;
  at: number;
  points: number;
  chain: boolean;
}

/** ボスの反撃。姿が変わった瞬間に起き、その日の終わりまで続く。 */
export interface FreeRaidCounter {
  at: number;
  dateKey: string;
  round: FreeRaidRound;
  /** 変わったあとの姿 */
  form: FreeRaidBossForm;
  /** 受けている間のダメージの倍率（差し入れで防ぐ前） */
  rate: number;
}

/** いま受けている反撃。 */
export interface FreeRaidActiveCounter extends FreeRaidCounter {
  /** 差し入れで防いだあとの、いまのダメージの倍率 */
  now: number;
  /** 差し入れが効いていて全部防いでいるか、半分だけ防いでいるか */
  blocked: boolean;
  halved: boolean;
}

/** 次の形態に替わる前のボスを倒した記録。 */
export interface FreeRaidKill {
  round: FreeRaidRound;
  at: number;
  finisher: string;
  goal: number;
}

/** その時刻の連鎖の様子。 */
export interface FreeRaidChainStatus {
  /** つながる時間のうちに攻撃した人数（自分も含む） */
  raiders: number;
  /** もう連鎖しているか（だれが攻撃しても連鎖する） */
  on: boolean;
  /** 自分がいま攻撃したら連鎖するか */
  mine: boolean;
  /** 連鎖まであと何人か（連鎖中は 0） */
  need: number;
  /** この時刻を過ぎると、数えている人が1人減る（だれもいなければ null） */
  until: number | null;
  /** 自分がいま攻撃したときに、先の攻撃がさかのぼって増えるぶん */
  extra: number;
}

export interface FreeRaidState {
  dateKey: string;
  /** 何日目か（1始まり） */
  day: number;
  dayCount: number;
  /** いま戦っているのが何番目の形態か */
  round: FreeRaidRound;
  /** 倒した記録（倒した順。最終形態も入る）と、いまの形態が出てきた時刻（最初のボスなら null） */
  kills: FreeRaidKill[];
  bornAt: number | null;
  /** いまのボスの最大体力 */
  goal: number;
  regen: FreeRaidRegenStep[];
  /** いまのボスの大きな超回復のルールが始まる時刻と、始まっていればその記録 */
  surgeFrom: number;
  surge: FreeRaidSurge | null;
  /** みんなが与えたダメージの合計（超回復で戻ったぶんは引かない） */
  points: number;
  todayPoints: number;
  /** ボスの残り体力（asOf 時点。超回復込み） */
  remaining: number;
  asOf: number;
  /** いまのボスを倒したか。次の形態が出てくると false に戻る */
  cleared: boolean;
  /** 期間が終わったか */
  over: boolean;
  /** いまのボスを倒した時刻と、とどめを刺した人 */
  clearedAt: Date | null;
  finisher: string | null;
  today: FreeRaidDay;
  /** 新しい順に、最近のぶんだけ */
  attacks: FreeRaidAttack[];
  /** 期間の最初からの全部（古い順）。振り返りのグラフに使う */
  history: FreeRaidAttack[];
  slots: FreeRaidSlotState[];
  members: FreeRaidMember[];
  activeCount: number;
  me: FreeRaidMember;
  days: FreeRaidDay[];
  /** 開始から asOf までの体力の推移と、日ごとの増減 */
  hpLog: FreeRaidHpPoint[];
  hpDays: FreeRaidHpDay[];
  coins: FreeRaidCoins;
  /** 全員のガチャとアイテムの記録と、自分のぶん */
  items: RaidItemsData;
  myItems: RaidMemberItems;
  /** 開始前の下見か（投稿はこの端末の中の練習になる） */
  preview: boolean;
  /** リキャストのルールが効いているか */
  recastOn: boolean;
  /** 連鎖攻撃のルールが効いているか（まだ総攻撃なら false）と、替わる時刻、つながる時間（分） */
  chainOn: boolean;
  chainFrom: number;
  chainMinutes: number;
  recentHits: FreeRaidRecentHit[];
  /** 姿ごとの超回復と反撃のルールが効いているか */
  stageOn: boolean;
  stageFrom: number;
  /** 今日のいちばん新しい反撃（無ければ null）と、いまのダメージの倍率 */
  counter: FreeRaidActiveCounter | null;
  /** 初日の開始時刻より前か（0:00〜7:00。案内だけで投稿できない） */
  waiting: boolean;
}

function emptyReps(): Record<FreeRaidSlotId, number> {
  return { pushup: 0, dips: 0, pullup: 0, kneeroll: 0, squat: 0 };
}

/**
 * 超回復の折れ線。速さが替わる時刻・姿が戻る体力・日付の変わり目・満タンになった時刻で折る
 * （日付で折るのは、増減を日ごとに分けるため）。最後の点が to の時点の体力。
 * 途中で大きな超回復が始まる時刻を過ぎたら、surge に入れて返す。
 */
function regenPath(
  from: RegenRule,
  start: FreeRaidHpPoint,
  to: number,
): { path: FreeRaidHpPoint[]; surge: FreeRaidSurge | null } {
  const { round, steps, goal, stageFrom, surgeFrom } = from;
  let rule = from;
  const cuts = [
    ...steps.map((s) => s.from),
    stageFrom,
    ...(laterBossOf(round)?.surge && !rule.surge ? [surgeFrom] : []),
    ...freeRaidDateKeys().map((k) => getDailyBoundariesJST(k).end.getTime()),
  ]
    .filter((t) => t > start.at && t < to)
    .sort((a, b) => a - b);
  const out: FreeRaidHpPoint[] = [];
  let { at, hp } = start;
  [...cuts, to].forEach((next) => {
    // 次に速さが替わる体力（姿の境目か満タン）までと、次の時刻までの、早いほうへ進む
    while (at < next) {
      const rate = regenRate(rule, at, hp);
      // 大きな超回復が終わる時刻でも、速さが替わる
      const ends = rule.surge && at < rule.surge.until ? rule.surge.until : Infinity;
      const stop = Math.min(next, ends);
      const ratios = laterBossOf(round)?.edges ?? (at < stageFrom ? [] : FORM_EDGES);
      const edges = ratios.map((r) => goal * r);
      const edge = Math.min(goal, ...edges.filter((e) => e > hp));
      const reach = rate > 0 && hp < goal ? at + ((edge - hp) / rate) * HOUR_MS : Infinity;
      if (reach < stop) {
        at = reach;
        hp = edge;
      } else {
        hp = Math.min(goal, hp + ((stop - at) / HOUR_MS) * rate);
        at = stop;
      }
      out.push({ at, hp });
      rule = { ...rule, surge: surgeAfter(rule, at, hp) };
    }
  });
  return { path: out, surge: rule.surge };
}

/** 体力の折れ線を、日ごとの増減にまとめる。 */
function summarizeHpDays(
  log: FreeRaidHpPoint[],
  dateKeys: string[],
): FreeRaidHpDay[] {
  let hp = log[0].hp;
  return dateKeys.map((dateKey) => {
    const { start, end } = getDailyBoundariesJST(dateKey);
    let damage = 0;
    let healed = 0;
    for (let i = 1; i < log.length; i++) {
      const [a, b] = [log[i - 1], log[i]];
      // 線は日付の変わり目で折れているので、始まりの時刻だけで日が決まる
      if (a.at < start.getTime() || a.at >= end.getTime()) continue;
      hp = b.hp;
      if (b.born) continue;
      if (b.at === a.at) damage += a.hp - b.hp;
      else healed += b.hp - a.hp;
    }
    return {
      dateKey,
      damage: roundPoints(damage),
      healed: roundPoints(healed),
      hp: roundPoints(hp),
    };
  });
}

export interface BuildFreeRaidInput {
  dateKey: string;
  userId: string;
  config: FreeRaidConfig;
  exercises: Partial<Record<FreeRaidSlotId, string>>;
  posts: FreeRaidPost[];
  usersMap: Record<
    string,
    {
      userName?: string;
      email?: string;
      lastActiveDateKey?: string;
      isGuest?: boolean;
      freeRaidLogins?: string[];
    }
  >;
  /** ガチャとアイテムの記録 */
  items?: RaidItemsData;
  preview?: boolean;
  /** 体力を計算する時刻 */
  now?: Date;
}

/**
 * 攻撃ごとの、連鎖になった時刻（連鎖しなければ null）。どこかから始まる chainMinutes の間に
 * 3人以上がいれば、その間の攻撃は先の人のぶんも含めてすべて連鎖になる。hits は時刻順。
 * 先の人の攻撃は、3人目がそろった時刻に連鎖になる。
 */
export function chainTimes(
  hits: { userId: string; at: number }[],
  minutes: number,
): (number | null)[] {
  const span = minutes * 60 * 1000;
  const out: (number | null)[] = hits.map(() => null);
  hits.forEach((first, i) => {
    const users = new Set<string>();
    let done: number | null = null;
    let end = i;
    while (end < hits.length && hits[end].at <= first.at + span) {
      users.add(hits[end].userId);
      if (done === null && users.size >= FREE_RAID_CHAIN_MEMBERS) done = hits[end].at;
      end += 1;
    }
    if (done === null) return;
    for (let k = i; k < end; k++) {
      const at = Math.max(done, hits[k].at);
      const before = out[k];
      out[k] = before === null ? at : Math.min(before, at);
    }
  });
  return out;
}

const clampGoal = (raw: number, max = LATER_GOAL_MAX) =>
  Math.min(max, Math.max(LATER_GOAL_MIN, Math.round(raw / 100) * 100));

/** 第二形態の最大体力。最初のボスを倒すまでの折れ線と、残り時間だけで決まるので、どの端末でも同じになる。 */
export function secondGoal(log: FreeRaidHpPoint[], bornAt: number): number {
  const from = log[0].at;
  const killedAt = log[log.length - 1].at;
  const healed = log.reduce((sum, p, i) => sum + (i ? Math.max(0, p.hp - log[i - 1].hp) : 0), 0);
  const perDay = (log[0].hp + healed) / (Math.max(HOUR_MS, killedAt - from) / DAY_MS);
  const days = Math.max(0, SECOND_GOAL_END - bornAt) / DAY_MS;
  return clampGoal(perDay * days * FREE_RAID_SECOND_RATIO);
}

/** 第三形態と最終形態の最大体力。倒す直前の3日に削った勢いと、残り時間（最終形態は1/4の昼まで）だけで決まる。 */
export function laterGoal(
  log: FreeRaidHpPoint[],
  killedAt: number,
  bornAt: number,
  { ratio, due, max }: FreeRaidLaterBoss,
): number {
  const from = Math.max(log[0].at, killedAt - PACE_MS);
  // 同じ時刻の2点で下がったぶんが攻撃（summarizeHpDays と同じ見分け方）
  const damage = log.reduce((sum, p, i) => {
    const hit = i > 0 && !p.born && p.at === log[i - 1].at && p.at > from;
    return sum + (hit ? Math.max(0, log[i - 1].hp - p.hp) : 0);
  }, 0);
  const perDay = damage / (Math.max(HOUR_MS, killedAt - from) / DAY_MS);
  const end = freeRaidEndAt();
  // 出てくるのが遅くても、残り時間の半分で倒れるぶんの体力は持たせる
  const until = due ? Math.max(Date.parse(due), (bornAt + end) / 2) : end;
  const days = Math.max(0, until - bornAt) / DAY_MS;
  return clampGoal(perDay * days * ratio, max);
}

/** 戦闘記録に残す件数 */
const ATTACK_LOG_SIZE = 8;

/** 期間ぶんの投稿から、ボスの残り体力・みんなの貢献・自分の点を組み立てる。 */
export function buildFreeRaidState({
  dateKey,
  userId,
  config,
  exercises,
  posts,
  usersMap,
  items = {},
  preview = false,
  now = new Date(),
}: BuildFreeRaidInput): FreeRaidState {
  const slotByKey: Record<string, FreeRaidSlot> = {};
  FREE_RAID_SLOTS.forEach((slot) => {
    const key = exercises[slot.id];
    if (key) slotByKey[key] = slot;
  });

  const members: Record<string, FreeRaidMember & { dayKeys: Set<string> }> = {};
  const memberOf = (uid: string) => {
    if (!members[uid]) {
      const u = usersMap[uid] || {};
      members[uid] = {
        userId: uid,
        // メールアドレスは全員に見えるため、名前が無くても使わない
        userName: u.userName || '名無しさん',
        isMe: uid === userId,
        points: 0,
        todayPoints: 0,
        share: 0,
        reps: emptyReps(),
        slotPoints: emptyReps(),
        activeDays: 0,
        power: Object.fromEntries(
          FREE_RAID_SLOTS.map((s) => [s.id, personalMultiplier(config, uid, s.id)]),
        ) as Record<FreeRaidSlotId, number>,
        recast: { pushup: 1, dips: 1, pullup: 1, kneeroll: 1, squat: 1 },
        boost: { pushup: 1, dips: 1, pullup: 1, kneeroll: 1, squat: 1 },
        slept: false,
        title: items[uid]?.title || null,
        dayKeys: new Set(),
      };
    }
    return members[uid];
  };

  // 対象の投稿だけを時刻順に並べる（体力は時刻順に計算するため）
  const hits = posts
    .map((p) => ({
      userId: p.userId,
      value: Number(p.value) || 0,
      slot: slotByKey[p.exerciseType],
      date: p.date,
      key: p.date ? getDailyDateKeyJST(p.date) : '',
    }))
    .filter((h) => h.slot && h.value > 0 && isFreeRaidOpen(h.date))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const isChainRule = (at: Date) => at.getTime() >= config.chainFrom;
  const raidersByDay: Record<string, Set<string>> = {};
  /** 連鎖攻撃に替わる前に記録した人。替わった後の人は数えず、付いた点を動かさない */
  const rallyByDay: Record<string, Set<string>> = {};
  hits.forEach((h) => {
    (raidersByDay[h.key] = raidersByDay[h.key] || new Set()).add(h.userId);
    if (!isChainRule(h.date)) {
      (rallyByDay[h.key] = rallyByDay[h.key] || new Set()).add(h.userId);
    }
  });
  const raidersOf = (key: string) => raidersByDay[key]?.size || 0;
  const isRally = (key: string) =>
    (rallyByDay[key]?.size || 0) >= FREE_RAID_RALLY_MEMBERS;
  const chainHits = hits.filter((h) => isChainRule(h.date));
  const chainedAt = chainTimes(
    chainHits.map((h) => ({ userId: h.userId, at: h.date.getTime() })),
    config.chainMinutes,
  );
  const chained = new Map(chainHits.map((h, i) => [h, chainedAt[i]]));
  /** その日・その種目に掛かるボーナス（連鎖攻撃は別に掛ける） */
  const bonusOf = (key: string, slot: FreeRaidSlot, at: Date) =>
    (weakSlotOf(key).id === slot.id ? FREE_RAID_WEAK_BONUS : 1) *
    (!isChainRule(at) && isRally(key) ? FREE_RAID_RALLY_BONUS : 1);

  let round: FreeRaidRound = 1;
  let goal = config.goal;
  const kills: FreeRaidKill[] = [];
  let bornAt: number | null = null;
  let hp = config.goal;
  let last = freeRaidStartAt().getTime();
  let clearedAt: Date | null = null;
  let finisher: string | null = null;
  const hpLog: FreeRaidHpPoint[] = [{ at: last, hp }];
  let surge: FreeRaidSurge | null = null;
  const ruleNow = (): RegenRule => ({
    round,
    steps: config.regen,
    goal,
    stageFrom: config.stageFrom,
    surgeFrom: round === 4 ? config.finalSurgeFrom : config.surgeFrom,
    bornAt,
    surge,
  });
  const regenUntil = (at: number) => {
    if (clearedAt || at <= last) return;
    const { path, surge: next } = regenPath(ruleNow(), { at: last, hp }, at);
    surge = next;
    hpLog.push(...path);
    hp = path[path.length - 1].hp;
    last = at;
  };
  /** at までに次の形態が出てきていれば、そこから戦い直す。倒したのと同じ時刻の攻撃は、まだ届かない */
  const bearNext = (at: number) => {
    const kill = kills[kills.length - 1];
    if (!kill || kill.round !== round || isLastRound(round) || at <= kill.at) return;
    const next = (round + 1) as Exclude<FreeRaidRound, 1>;
    // 出せる時刻が決まっているのは、遊んでいる途中で足した形態だけ
    const openAt = { 2: config.secondFrom, 3: config.thirdFrom, 4: config.thirdFrom }[next];
    const born = Math.max(kill.at, openAt);
    if (at < born || born >= freeRaidEndAt()) return;
    round = next;
    bornAt = born;
    goal =
      next === 2
        ? secondGoal(hpLog, born)
        : laterGoal(hpLog, kill.at, born, FREE_RAID_LATER_BOSSES[next]);
    hp = goal;
    last = born;
    worst = 1;
    surge = null;
    clearedAt = null;
    finisher = null;
    // 倒す前の攻撃があとから連鎖で増えても、次の形態の体力は減らさない（点には入る）
    pending = [];
    if (born > kill.at) hpLog.push({ at: born, hp: 0 });
    hpLog.push({ at: born, hp, born: round });
  };

  // 反撃は、その姿に初めてなったときの1回だけ（超回復で前の姿に戻っても、くり返さない）
  const counters: FreeRaidCounter[] = [];
  let worst: FreeRaidBossForm = 1;
  /** いまの時刻（使ったばかりのアイテムも効いているものとして見る） */
  const clock = itemClock(items, now.getTime());
  // 前のボスの反撃は、次の形態が出てきたら終わる
  const counterRate = (key: string, at: number, until = at): number => {
    if (round !== 1 && clearedAt) return 1;
    const rate = Math.min(
      1,
      ...counters
        .filter((c) => c.round === round && c.dateKey === key && c.at < until)
        .map((c) => c.rate),
    );
    if (rate === 1 || !snackOn(items, at)) return rate;
    return 1 - (1 - rate) * (1 - (laterBossOf(round)?.snackBlock ?? 1));
  };
  /**
   * 先の攻撃が連鎖で増えたぶん。体力は、3人目がそろった時刻に減らす。
   * さかのぼって減らすと、姿が変わった時刻がずれて、ほかの人の付いた点まで動いてしまう。
   */
  let pending: { at: number; points: number }[] = [];

  // 人と種目ごとの、リキャストで下がった量と、その時刻
  const { recastFrom } = config;
  const cooling: Record<string, { uid: string; slot: FreeRaidSlot; down: number; at: number }> = {};
  const downAt = (uid: string, slot: FreeRaidSlot, at: number, massagedUntil = at) => {
    const c = cooling[`${uid}_${slot.id}`];
    if (c && massagedBetween(items, uid, slot.id, c.at, massagedUntil)) return 0;
    return c ? recoverRecast(c.down, (at - c.at) / HOUR_MS) : 0;
  };

  const attacks: FreeRaidAttack[] = [];
  const byDay: Record<string, number> = {};
  const slotPoints = emptyReps();
  /** 人と日ごとの、点が付く最初の攻撃の時刻（早寝はこれだけに効く） */
  const firstAt: Record<string, number> = {};
  /** 自分がその日にやった種目 */
  const myKinds: Record<string, Set<FreeRaidSlotId>> = {};
  const recentHits: FreeRaidRecentHit[] = [];
  const recentFrom = now.getTime() - config.chainMinutes * 60 * 1000;
  hits.forEach((h) => {
    const { userId: uid, value, slot, date, key } = h;
    const chainAt = chained.get(h) ?? null;
    const chain = chainAt !== null;
    const at = date.getTime();
    bearNext(at);
    regenUntil(at);
    const cheat = cheatAt(items, uid, at);
    const resting = cheat?.phase === 'rest';
    // チートデイの0ptの間の攻撃では、早寝もリキャストも使わない
    if (!resting) firstAt[`${uid}_${key}`] ??= at;
    const slept = firstAt[`${uid}_${key}`] === at && sleepOn(items, uid, at);
    let plain =
      value *
      pointsPerRep(config, uid, slot, at) *
      bonusOf(key, slot, date) *
      itemBonus(items, uid, slot.id, at) *
      (slept ? RAID_SLEEP_BONUS : 1) *
      counterRate(key, at);
    if (recastFrom !== null && at >= recastFrom && !resting) {
      const { factor, down } = applyRecast(
        downAt(uid, slot, at),
        value * slotMultiplier(slot, at),
      );
      plain *= factor;
      cooling[`${uid}_${slot.id}`] = { uid, slot, down, at };
    }
    const pts = plain * (chain ? FREE_RAID_CHAIN_BONUS : 1);
    if (isChainRule(date) && at >= recentFrom) {
      recentHits.push({ userId: uid, at, points: pts, chain });
    }
    if (chainAt !== null && chainAt > at) {
      pending.push({ at: chainAt, points: pts - plain });
      hp -= plain;
    } else {
      hp -= pts;
    }
    hp -= pending.filter((p) => p.at <= at).reduce((sum, p) => sum + p.points, 0);
    pending = pending.filter((p) => p.at > at);
    if (!clearedAt) hpLog.push({ at: last, hp: Math.max(0, hp) });
    // 表示が 0 になる端数（攻撃の合間に戻ったごくわずかな体力）も、倒したことにする
    if (!clearedAt && roundPoints(hp) <= 0) {
      clearedAt = date;
      finisher = memberOf(uid).userName;
      kills.push({ round, at, finisher, goal });
    }
    if (!clearedAt) surge = surgeAfter(ruleNow(), at, hp);
    const form = bossForm(hp, goal, round);
    if (!clearedAt && form > worst) {
      // 1回で2つ先の姿まで進んだら、強いほうの反撃を受ける
      const rate = laterBossOf(round)?.counterRates[form - 2] ?? FREE_RAID_COUNTER_RATE;
      worst = form;
      if (at >= config.stageFrom) counters.push({ at, dateKey: key, round, form, rate });
    }
    const m = memberOf(uid);
    m.points += pts;
    m.reps[slot.id] += value;
    m.slotPoints[slot.id] += pts;
    m.dayKeys.add(key);
    if (key === dateKey) m.todayPoints += pts;
    if (m.isMe) (myKinds[key] = myKinds[key] || new Set()).add(slot.id);
    byDay[key] = (byDay[key] || 0) + pts;
    slotPoints[slot.id] += pts;

    // まとめて投稿したセットは同じ時刻になるので、1回の攻撃として足す
    const id = `${uid}_${slot.id}_${date.getTime()}`;
    const same = attacks.find((a) => a.id === id);
    if (same) {
      same.reps += value;
      same.points += pts;
    } else {
      attacks.push({
        id,
        userId: uid,
        userName: m.userName,
        isMe: m.isMe,
        slotId: slot.id,
        label: slot.label,
        reps: value,
        points: pts,
        weak: weakSlotOf(key).id === slot.id,
        chain,
        cheat: cheat?.phase ?? null,
        at: date,
      });
    }
  });
  // 投稿の時刻が端末の時計より先でも、体力が巻き戻らないようにする
  // 端末の時計が遅れていても、倒した人にはすぐ次の形態が出るようにする
  bearNext(Math.max(now.getTime(), hits.length ? hits[hits.length - 1].date.getTime() + 1 : 0));
  regenUntil(now.getTime());

  // まだ記録が無くても、今日アプリを開いた人は並べる（誰が未着手か分かるように）
  const totals: Record<string, number> = {};
  Object.values(members).forEach((m) => {
    totals[m.userId] = m.points;
  });
  Object.keys(usersMap).forEach((uid) => {
    if (isDailyActiveUser(usersMap[uid], uid, dateKey, totals, userId)) memberOf(uid);
  });
  const me = memberOf(userId);

  const claimed = usersMap[userId]?.freeRaidLogins;
  const loginDays = freeRaidDateKeys().filter(
    (k) => k <= dateKey && Array.isArray(claimed) && claimed.includes(k),
  );
  const todayKinds = myKinds[dateKey]?.size || 0;
  const kindsDays = Object.values(myKinds).filter(
    (kinds) => kinds.size >= FREE_RAID_COIN_KINDS_GOAL,
  ).length;
  const killBonus = kills.reduce((sum, k) => sum + (FREE_RAID_COIN_KILL[k.round] ?? 0), 0);
  const earned =
    killBonus +
    loginDays.reduce((sum, k) => sum + loginCoins(k), 0) +
    members[userId].dayKeys.size * FREE_RAID_COIN_DAY +
    kindsDays * FREE_RAID_COIN_KINDS;
  const myItems = items[userId] || emptyRaidItems();
  const coins: FreeRaidCoins = {
    // 引いたあとに投稿を消すと足りなくなる。そのぶんは、もらい直すまで 0 枚と見せる
    total: Math.max(0, earned - myItems.pulled * RAID_GACHA_COST),
    earned,
    loginDays,
    loginDone: loginDays.includes(dateKey),
    todayDone: members[userId].dayKeys.has(dateKey),
    todayKinds,
    kindsDone: todayKinds >= FREE_RAID_COIN_KINDS_GOAL,
    killBonus,
  };

  Object.values(cooling).forEach(({ uid, slot }) => {
    // 使った時刻はサーバーの時計なので、端末の時計が遅れていても、使ったものは効いている
    memberOf(uid).recast[slot.id] = 1 - downAt(uid, slot, now.getTime(), Infinity);
  });

  const list = Object.values(members);
  const total = roundPoints(list.reduce((s, m) => s + m.points, 0));
  list.forEach((m) => {
    m.slept = firstAt[`${m.userId}_${dateKey}`] === undefined && sleepOn(items, m.userId, clock);
    FREE_RAID_SLOTS.forEach(({ id }) => {
      m.boost[id] = itemBonus(items, m.userId, id, clock) * (m.slept ? RAID_SLEEP_BONUS : 1);
    });
    m.points = roundPoints(m.points);
    m.todayPoints = roundPoints(m.todayPoints);
    m.slotPoints = splitPoints(m.slotPoints, m.points);
    m.share = total > 0 ? m.points / total : 0;
    m.activeDays = m.dayKeys.size;
  });
  list.sort(
    (a, b) =>
      b.points - a.points ||
      a.userName.localeCompare(b.userName) ||
      a.userId.localeCompare(b.userId),
  );

  const todayCounter = clearedAt
    ? undefined
    : counters.filter((c) => c.round === round && c.dateKey === dateKey).pop();
  const dateKeys = freeRaidDateKeys();
  const dayOf = (k: string): FreeRaidDay => ({
    dateKey: k,
    day: dateKeys.indexOf(k) + 1,
    points: roundPoints(byDay[k] || 0),
    raiders: raidersOf(k),
    rally: isRally(k),
    chained: attacks.filter((a) => a.chain && getDailyDateKeyJST(a.at) === k).length,
    counters: counters.filter((c) => c.dateKey === k).length,
    weak: weakSlotOf(k),
  });
  return {
    dateKey,
    day: dateKeys.indexOf(dateKey) + 1,
    dayCount: dateKeys.length,
    round,
    kills,
    bornAt,
    goal,
    regen: config.regen,
    surgeFrom: ruleNow().surgeFrom,
    surge,
    points: total,
    todayPoints: roundPoints(byDay[dateKey] || 0),
    remaining: clearedAt ? 0 : roundPoints(Math.max(0, hp)),
    asOf: now.getTime(),
    cleared: clearedAt !== null,
    over: now.getTime() >= freeRaidEndAt(),
    clearedAt,
    finisher,
    today: dayOf(dateKey),
    attacks: attacks.slice(-ATTACK_LOG_SIZE).reverse(),
    history: attacks,
    slots: FREE_RAID_SLOTS.map((slot) => ({
      slot,
      exerciseKey: exercises[slot.id] || null,
      personal: personalMultiplier(config, userId, slot.id),
      weak: weakSlotOf(dateKey).id === slot.id,
      rate: roundPoints(
        pointsPerRep(config, userId, slot, now.getTime()) * bonusOf(dateKey, slot, now) *
          me.boost[slot.id] *
          counterRate(dateKey, clock, Infinity) *
          me.recast[slot.id],
      ),
      recast: me.recast[slot.id],
      recastDoneAt:
        me.recast[slot.id] < 1
          ? now.getTime() +
            ((1 - me.recast[slot.id]) / FREE_RAID_RECAST_DROP) *
              FREE_RAID_RECAST_HOURS *
              HOUR_MS
          : null,
      boost: me.boost[slot.id],
      myReps: me.reps[slot.id],
      teamPoints: roundPoints(slotPoints[slot.id]),
    })),
    members: list,
    activeCount: list.filter((m) => m.points > 0).length,
    me,
    days: dateKeys
      .filter((k) => k <= dateKey)
      .map(dayOf),
    hpLog,
    hpDays: summarizeHpDays(
      hpLog,
      dateKeys.filter((k) => k <= dateKey),
    ),
    coins,
    items,
    myItems,
    preview,
    recastOn: recastFrom !== null && now.getTime() >= recastFrom,
    chainOn: isChainRule(now),
    chainFrom: config.chainFrom,
    chainMinutes: config.chainMinutes,
    recentHits,
    stageOn: now.getTime() >= config.stageFrom,
    stageFrom: config.stageFrom,
    counter: todayCounter
      ? activeCounter(todayCounter, counterRate(dateKey, clock, Infinity), !!snackOn(items, clock))
      : null,
    waiting: now < freeRaidStartAt(),
  };
}

function activeCounter(c: FreeRaidCounter, now: number, snack: boolean): FreeRaidActiveCounter {
  return { ...c, now, blocked: now === 1, halved: snack && now < 1 };
}

/** now 時点の連鎖の様子。連鎖攻撃のルールが無い日・開始前・討伐後は null。 */
export function freeRaidChainAt(
  state: FreeRaidState,
  now: number,
): FreeRaidChainStatus | null {
  if (!state.chainOn || state.cleared || state.waiting) return null;
  const span = state.chainMinutes * 60 * 1000;
  const recent = state.recentHits.filter((h) => h.at >= now - span);
  const lastOf: Record<string, number> = {};
  recent.forEach((h) => {
    lastOf[h.userId] = Math.max(lastOf[h.userId] || 0, h.at);
  });
  const lasts = Object.values(lastOf).sort((a, b) => b - a);
  const raiders = lasts.length;
  const on = raiders >= FREE_RAID_CHAIN_MEMBERS;
  const mine =
    raiders + (state.me.userId in lastOf ? 0 : 1) >= FREE_RAID_CHAIN_MEMBERS;
  return {
    raiders,
    on,
    mine,
    need: Math.max(0, FREE_RAID_CHAIN_MEMBERS - raiders),
    until: raiders
      ? lasts[Math.min(raiders, FREE_RAID_CHAIN_MEMBERS) - 1] + span
      : null,
    extra: mine
      ? recent
          // 倒す前の攻撃が増えるぶんは、次の形態には届かない
          .filter((h) => !h.chain && h.at > (state.kills[state.kills.length - 1]?.at ?? 0))
          .reduce((sum, h) => sum + h.points * (FREE_RAID_CHAIN_BONUS - 1), 0)
      : 0,
  };
}

/** 自分がいま攻撃したときに掛かる、連鎖攻撃の倍率。 */
export function chainBonusAt(state: FreeRaidState, now: number): number {
  return freeRaidChainAt(state, now)?.mine ? FREE_RAID_CHAIN_BONUS : 1;
}

/** 自分のその種目に、いま掛かるアイテムの倍率。開いたままでも、時間で切れるものが切れるように出す。 */
export function boostAt(state: FreeRaidState, slotId: FreeRaidSlotId, now: number): number {
  const { items, me } = state;
  const at = itemClock(items, now);
  return (
    itemBonus(items, me.userId, slotId, at) *
    (me.slept && sleepOn(items, me.userId, at) ? RAID_SLEEP_BONUS : 1)
  );
}

/** 自分がいまその種目をやったときの、1回あたりのポイント。 */
export function rateAt(state: FreeRaidState, s: FreeRaidSlotState, now: number): number {
  return roundPoints(pointsAtFull(state, s, now) * s.recast * chainBonusAt(state, now));
}

/** 自分がその種目を reps 回やったときのポイント。リキャストで下がっていくぶんも入れる。 */
export function attackPoints(
  state: FreeRaidState,
  s: FreeRaidSlotState,
  reps: number,
  now = state.asOf,
): number {
  const full = pointsAtFull(state, s, now) * chainBonusAt(state, now);
  if (!state.recastOn) return roundPoints(reps * full);
  return roundPoints(
    reps * full * applyRecast(1 - s.recast, reps * slotMultiplier(s.slot, now)).factor,
  );
}

/** リキャストが元どおりのときの、1回あたりのポイント。 */
function pointsAtFull(state: FreeRaidState, s: FreeRaidSlotState, now: number): number {
  return (
    roundPoints(slotMultiplier(s.slot, now) * s.personal) *
    (s.weak ? FREE_RAID_WEAK_BONUS : 1) *
    boostAt(state, s.slot.id, now) *
    (state.counter?.now ?? 1) *
    (!state.chainOn && state.today.rally ? FREE_RAID_RALLY_BONUS : 1)
  );
}

/** now 時点の残り体力と、大きな超回復。 */
function regenAt(state: FreeRaidState, now: number): { hp: number; surge: FreeRaidSurge | null } {
  const { remaining: hp, surge, asOf } = state;
  if (state.cleared || state.waiting || now <= asOf) return { hp, surge };
  const next = regenPath(regenRuleOf(state), { at: asOf, hp }, now);
  return { hp: next.path[next.path.length - 1].hp, surge: next.surge };
}

/** 画面を開いたままでも超回復が進んで見えるように、now 時点の残り体力を出す。 */
export const freeRaidHpAt = (state: FreeRaidState, now: number): number => regenAt(state, now).hp;

/** 大きな超回復の最中なら、終わる時刻。そうでなければ null。 */
export function freeRaidSurgeUntil(state: FreeRaidState, now: number): number | null {
  const { surge } = regenAt(state, now);
  return !state.cleared && surge && now < surge.until ? surge.until : null;
}

const regenRuleOf = (state: FreeRaidState): RegenRule => ({
  round: state.round,
  steps: state.regen,
  goal: state.goal,
  stageFrom: state.stageFrom,
  surgeFrom: state.surgeFrom,
  bornAt: state.bornAt,
  surge: state.surge,
});

/** now 時点の、ふだんの超回復の速さ（1時間あたり。大きな超回復は入れない）。 */
export function freeRaidRegenAt(state: FreeRaidState, now: number): number {
  const rule = { ...regenRuleOf(state), surge: null };
  return roundPoints(regenRate(rule, now, freeRaidHpAt(state, now)));
}

/** 最初のボスが次に姿を変える体力と、変わったあとの超回復の速さ。最後の姿なら null。 */
export function nextStage(
  state: FreeRaidState,
  now: number,
): { hp: number; perHour: number } | null {
  const form = bossForm(freeRaidHpAt(state, now), state.goal);
  if (form === 0 || form === 5) return null;
  return {
    hp: state.goal * FORM_EDGES[form - 1],
    perHour: roundPoints(regenPerHourAt(state.regen, now) * FREE_RAID_STAGE_REGEN[form]),
  };
}

/** ボスの姿。1 が最初で、体力が減るほど傷つきながら強くなる。5 まであるのは最初のボスだけ。0 は討伐後。 */
export type FreeRaidBossForm = 0 | 1 | 2 | 3 | 4 | 5;

export function bossForm(
  hp: number,
  goal: number,
  round: FreeRaidRound = 1,
): FreeRaidBossForm {
  const p = goal > 0 ? hp / goal : 0;
  if (p <= 0) return 0;
  const boss = laterBossOf(round);
  if (boss) return (1 + boss.edges.filter((r) => p <= r).length) as FreeRaidBossForm;
  if (p <= 0.2) return 5;
  if (p <= 0.4) return 4;
  if (p <= 0.6) return 3;
  if (p <= 0.8) return 2;
  return 1;
}

export const BOSS_FORM_LABEL: Record<FreeRaidBossForm, string> = {
  1: 'まだ小手調べ',
  2: 'パンプアップ',
  3: 'ムキムキ',
  4: '巨大化',
  5: '満身創痍の最終形態',
  0: '討伐完了',
};

/** 画面に出すボスの名前と、姿の説明。 */
export const bossName = (round: FreeRaidRound): string =>
  laterBossOf(round)?.name ?? FREE_RAID_BOSS_NAME;
export function bossMood(round: FreeRaidRound, form: FreeRaidBossForm): string {
  const boss = laterBossOf(round);
  if (!boss) return BOSS_FORM_LABEL[form];
  if (form === 0) return isLastRound(round) ? '完全討伐' : '討伐完了';
  return form === 1 ? boss.label : `${boss.label}・本気`;
}

/** 結果の短い表示（討伐したか、残り体力）。 */
export function raidResultLabel(state: FreeRaidState): string {
  if (state.cleared) return isLastRound(state.round) ? '完全討伐' : '討伐完了';
  return `残り ${formatPoints(Math.ceil(state.remaining))}pt`;
}
