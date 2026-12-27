// =====================================================================
// 年末年始レイドのガチャとアイテム（純粋関数）
//
// コインの枚数は保存しない。もらった枚数は投稿とログインの記録から毎回数え、
// 使った枚数は「引いた記録の数 × 1回の値段」で決まる。だから枚数だけがずれることがない。
//
// 記録は settings_free/free_raid_items に全員ぶんを1つにまとめて置く。
//   members.<uid>.pulls.<何回目か> = { prize, at }
//   members.<uid>.uses.<何回目か>  = { item, slot, at }
//   members.<uid>.title            = 付けている称号
// 「何回目か」を番号にして、画面で見えていた番号と違えば断る。2度押しや、別の端末で
// 同時に引いたときも、1回ぶんしか記録されない（書き込みは raid-items-engine.ts）。
//
// アイテムの効き目は、使った時刻より後の攻撃だけに付く。それまでの点は動かない。
// 効いている時間は effectSpan に1か所でまとめ、点の計算も画面の表示もここから出す。
// =====================================================================
import { getDailyBoundariesJST, getDailyDateKeyJST } from './daily-mission';
import { FREE_RAID_END_DATE_KEY, type FreeRaidSlotId } from './free-raid';

const HOUR_MS = 60 * 60 * 1000;

/** 設定の置き場所（settings_free/）。個人倍率などの free_raid とは分ける */
export const RAID_ITEMS_DOC = 'free_raid_items';
/** ガチャ1回のコイン */
export const RAID_GACHA_COST = 2;
/** ガチャを引けるようになる時刻と、その表示 */
export const RAID_GACHA_OPEN_AT = Date.parse('2026-12-28T07:00:00+09:00');
export const RAID_GACHA_OPEN_LABEL = '12/28 朝7:00';
/** 倍率と、効く長さ */
export const RAID_PROTEIN_BONUS = 1.1;
export const RAID_SNACK_BONUS = 1.1;
export const RAID_WATER_BONUS = 1.05;
export const RAID_WATER_HOURS = 3;
export const RAID_CREATINE_BONUS = 1.05;
export const RAID_CREATINE_DAYS = 3;
export const RAID_SLEEP_BONUS = 1.2;
/** 早寝を使える時刻（この時から24:00まで） */
export const RAID_SLEEP_HOUR = 20;
/** チートデイ: 休む時間（0pt）と、そのあと強くなる時間 */
export const RAID_CHEAT_REST_HOURS = 12;
export const RAID_CHEAT_BOOST_HOURS = 24;
export const RAID_CHEAT_BONUS = 2;

/** massage は「ストレッチ」の id。前の名前（マッサージ）で引いた記録を、そのまま使えるようにする */
export type RaidItemId =
  | 'protein'
  | 'water'
  | 'massage'
  | 'sleep'
  | 'creatine'
  | 'snack'
  | 'cheatday';

/** 景品のランク。後ろほど出にくく、引いたときの演出が豪華になる */
export type RaidRank = 'N' | 'R' | 'SR' | 'SSR';
export const RAID_RANKS: RaidRank[] = ['N', 'R', 'SR', 'SSR'];

export interface RaidItem {
  id: RaidItemId;
  label: string;
  /** 効き目の説明 */
  effect: string;
  /** 使うときに種目を1つ選ぶか */
  needsSlot: boolean;
  rank: RaidRank;
  /** 出る確率（%） */
  chance: number;
}

export const RAID_ITEMS: RaidItem[] = [
  {
    id: 'protein',
    label: 'プロテイン',
    effect: `自分の1種目が、使った日の間 ${RAID_PROTEIN_BONUS}倍`,
    needsSlot: true,
    rank: 'N',
    chance: 28,
  },
  {
    id: 'water',
    label: '水分補給',
    effect: `自分の全種目が、使ってから${RAID_WATER_HOURS}時間 ${RAID_WATER_BONUS}倍`,
    needsSlot: false,
    rank: 'N',
    chance: 20,
  },
  {
    id: 'massage',
    label: 'ストレッチ',
    effect: '自分の1種目のリキャストを、すぐ元どおりに',
    needsSlot: true,
    rank: 'R',
    chance: 13,
  },
  {
    id: 'sleep',
    label: '早寝',
    effect: `夜${RAID_SLEEP_HOUR}:00〜24:00に使うと、次の日の最初の攻撃が ${RAID_SLEEP_BONUS}倍`,
    needsSlot: false,
    rank: 'R',
    chance: 10,
  },
  {
    id: 'creatine',
    label: 'クレアチン',
    effect: `自分の全種目が、使った日から${RAID_CREATINE_DAYS}日間 ${RAID_CREATINE_BONUS}倍`,
    needsSlot: false,
    rank: 'SR',
    chance: 6,
  },
  {
    id: 'snack',
    label: '差し入れ',
    effect: `全員のダメージが、使った日の間 ${RAID_SNACK_BONUS}倍`,
    needsSlot: false,
    rank: 'SR',
    chance: 6,
  },
  {
    id: 'cheatday',
    label: 'チートデイ',
    effect: `使うと${RAID_CHEAT_REST_HOURS}時間は0pt。そのあと${RAID_CHEAT_BOOST_HOURS}時間、自分のダメージが${RAID_CHEAT_BONUS}倍`,
    needsSlot: false,
    rank: 'SSR',
    chance: 3,
  },
];
/** 称号と金の称号が出る確率（%）。それぞれ、まだ持っていないものから出る */
export const RAID_TITLE_CHANCE = 12;
export const RAID_GOLD_TITLE_CHANCE = 2;

/** そのランクが出る確率（%）。 */
export function rankChance(rank: RaidRank): number {
  const items = RAID_ITEMS.filter((i) => i.rank === rank).reduce((sum, i) => sum + i.chance, 0);
  return (
    items +
    (rank === 'R' ? RAID_TITLE_CHANCE : 0) +
    (rank === 'SSR' ? RAID_GOLD_TITLE_CHANCE : 0)
  );
}

export const RAID_TITLES: Record<string, string> = {
  hatsumode: '初詣はジム派',
  neshogatsu: '寝正月とは無縁',
  mochi: '餅よりプロテイン',
  otoshidama: 'お年玉は筋肉',
  toshikoshi: '年越しパンプ',
  sanganichi: '三が日の鉄人',
  hinode: '初日の出トレーニー',
  chokaifuku: '超回復の達人',
};
const GOLD_TITLES = ['sanganichi', 'hinode', 'chokaifuku'];
export const isGoldTitle = (id: string): boolean => GOLD_TITLES.includes(id);

/** 引いて出るもの。称号は 'title:mochi' の形 */
export type RaidPrize = RaidItemId | `title:${string}`;

const itemIds = new Set<string>(RAID_ITEMS.map((i) => i.id));

export function raidItemOf(id: string): RaidItem | null {
  return RAID_ITEMS.find((i) => i.id === id) || null;
}

/** 'title:mochi' → 'mochi'。称号でなければ null。 */
export function titleIdOf(prize: string): string | null {
  const id = prize.startsWith('title:') ? prize.slice(6) : '';
  return Object.prototype.hasOwnProperty.call(RAID_TITLES, id) ? id : null;
}

export interface RaidUse {
  item: RaidItemId;
  slot: FreeRaidSlotId | null;
  at: number;
}

export interface RaidMemberItems {
  /** 引いた回数。中身が読めない記録も1回と数え、コインを返さない */
  pulled: number;
  /** 次に引く番号・次に使う番号 */
  nextPull: number;
  nextUse: number;
  prizes: RaidPrize[];
  uses: RaidUse[];
  title: string | null;
}

/** uid → その人の記録 */
export type RaidItemsData = Record<string, RaidMemberItems>;

export const emptyRaidItems = (): RaidMemberItems => ({
  pulled: 0,
  nextPull: 1,
  nextUse: 1,
  prizes: [],
  uses: [],
  title: null,
});

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

/** Firestore の時刻でもミリ秒でも受け取る。 */
function toMillis(v: unknown): number {
  const ts = v as { toMillis?: () => number } | null;
  return typeof ts?.toMillis === 'function' ? ts.toMillis() : typeof v === 'number' ? v : NaN;
}

/** 番号の付いた記録を、番号順に並べる。 */
function numbered(v: unknown): [number, Record<string, unknown>][] {
  return Object.entries(asRecord(v))
    .map(([n, row]): [number, Record<string, unknown>] => [Number(n), asRecord(row)])
    .filter(([n]) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a[0] - b[0]);
}

/** 保存した記録を信用できる形に整える。 */
export function sanitizeRaidItems(raw: unknown, slotIds: FreeRaidSlotId[]): RaidItemsData {
  const out: RaidItemsData = {};
  Object.entries(asRecord(asRecord(raw).members)).forEach(([uid, row]) => {
    const src = asRecord(row);
    const pulls = numbered(src.pulls);
    const uses = numbered(src.uses);
    const prizes = pulls
      .map(([, p]) => String(p.prize))
      .filter((p) => itemIds.has(p) || titleIdOf(p)) as RaidPrize[];
    const title = titleIdOf(`title:${String(src.title)}`);
    out[uid] = {
      pulled: pulls.length,
      nextPull: (pulls[pulls.length - 1]?.[0] || 0) + 1,
      nextUse: (uses[uses.length - 1]?.[0] || 0) + 1,
      prizes,
      uses: uses
        .map(([, u]) => ({
          item: String(u.item) as RaidItemId,
          slot: slotIds.find((id) => id === u.slot) || null,
          at: toMillis(u.at),
        }))
        .filter((u) => {
          const item = raidItemOf(u.item);
          return !!item && Number.isFinite(u.at) && (!item.needsSlot || u.slot !== null);
        }),
      // 持っていない称号は付けられない
      title: title && prizes.includes(`title:${title}`) ? title : null,
    };
  });
  return out;
}

/** 持っている数（引いた数 − 使った数）。 */
export function itemCount(mine: RaidMemberItems, item: RaidItemId): number {
  const got = mine.prizes.filter((p) => p === item).length;
  return Math.max(0, got - mine.uses.filter((u) => u.item === item).length);
}

/** 持っている称号（手に入れた順、重複なし）。 */
export function ownedTitles(mine: RaidMemberItems): string[] {
  return [...new Set(mine.prizes.map(titleIdOf).filter((t): t is string => !!t))];
}

/** その景品のランク。 */
export function prizeRank(prize: RaidPrize): RaidRank {
  const title = titleIdOf(prize);
  if (title) return isGoldTitle(title) ? 'SSR' : 'R';
  return raidItemOf(prize)?.rank || 'N';
}

/**
 * ガチャを1回引く。random は 0 以上 1 未満の数を返す関数。
 * 称号がそろっていたら代わりにプロテイン、金の称号なら差し入れが出る（はずれは無い）。
 */
export function drawPrize(owned: string[], random: () => number): RaidPrize {
  let r = random() * 100;
  for (const item of RAID_ITEMS) {
    if (r < item.chance) return item.id;
    r -= item.chance;
  }
  const gold = r >= RAID_TITLE_CHANCE;
  const rest = Object.keys(RAID_TITLES).filter(
    (t) => isGoldTitle(t) === gold && !owned.includes(t),
  );
  if (rest.length === 0) return gold ? 'snack' : 'protein';
  return `title:${rest[Math.min(rest.length - 1, Math.floor(random() * rest.length))]}`;
}

export const RAID_ITEM_ERRORS = {
  early: `ガチャは${RAID_GACHA_OPEN_LABEL}に解禁します`,
  stale: 'ほかの画面で先に操作されていました。最新の状態を読み直しました',
  coins: 'コインが足りません',
  none: 'そのアイテムを持っていません',
  active: 'もう効いています',
  night: `早寝は、夜${RAID_SLEEP_HOUR}:00〜24:00に使えます`,
  late: 'レイドの終わりに間に合わないので、もう使えません',
} as const;
export type RaidItemError = keyof typeof RAID_ITEM_ERRORS;

/** 引いてよいか。n は画面で見えていた「次に引く番号」、earned はもらったコインの合計、at は今の時刻。 */
export function checkPull(
  mine: RaidMemberItems,
  n: number,
  earned: number,
  at: number,
): RaidItemError | null {
  if (at < RAID_GACHA_OPEN_AT) return 'early';
  if (mine.nextPull !== n) return 'stale';
  return earned - mine.pulled * RAID_GACHA_COST < RAID_GACHA_COST ? 'coins' : null;
}

const raidEndAt = () => getDailyBoundariesJST(FREE_RAID_END_DATE_KEY).end.getTime();

/** 使ったアイテムが効く時間（from 以上 until 未満）。 */
export function effectSpan(u: { item: RaidItemId; at: number }): { from: number; until: number } {
  const dayEnd = getDailyBoundariesJST(getDailyDateKeyJST(new Date(u.at))).end.getTime();
  const until: Record<RaidItemId, number> = {
    protein: dayEnd,
    snack: dayEnd,
    water: u.at + RAID_WATER_HOURS * HOUR_MS,
    creatine: dayEnd + (RAID_CREATINE_DAYS - 1) * 24 * HOUR_MS,
    sleep: dayEnd + 24 * HOUR_MS,
    cheatday: Math.min(
      u.at + (RAID_CHEAT_REST_HOURS + RAID_CHEAT_BOOST_HOURS) * HOUR_MS,
      raidEndAt(),
    ),
    // その場でリキャストを戻すだけで、続く効き目は無い（massagedBetween）
    massage: u.at,
  };
  // 早寝は、次の日になってから効く
  return { from: u.item === 'sleep' ? dayEnd : u.at, until: until[u.item] };
}

const isOn = (u: RaidUse, at: number) => {
  const { from, until } = effectSpan(u);
  return from <= at && at < until;
};
/** at の時点で効いている、その人のアイテム（無ければ undefined）。 */
const activeUse = (data: RaidItemsData, uid: string, item: RaidItemId, at: number) =>
  data[uid]?.uses.find((u) => u.item === item && isOn(u, at));

/**
 * 「いま」の時刻。使った時刻はサーバーの時計なので、端末の時計が少し遅れていても、
 * 使ったばかりのアイテムが効いているものとして見せる。
 */
export function itemClock(data: RaidItemsData, now: number): number {
  const ahead = Object.values(data)
    .flatMap((m) => m.uses.map((u) => u.at))
    .filter((at) => at > now && at - now < 10 * 60 * 1000);
  return Math.max(now, ...ahead);
}

/** いま使ってよいか。同じ効き目は重ならないので、効いている間は断って無駄にしない。 */
export function checkUse(
  data: RaidItemsData,
  uid: string,
  n: number,
  item: RaidItemId,
  slot: FreeRaidSlotId | null,
  at: number,
): RaidItemError | null {
  const mine = data[uid] || emptyRaidItems();
  if (mine.nextUse !== n) return 'stale';
  if (itemCount(mine, item) <= 0) return 'none';
  const today = getDailyDateKeyJST(new Date(at));
  switch (item) {
    case 'protein':
      return slot && proteinOn(data, uid, slot, at) ? 'active' : null;
    case 'snack':
      return snackOn(data, at) ? 'active' : null;
    case 'sleep': {
      if (today >= FREE_RAID_END_DATE_KEY) return 'late';
      const { start, end } = getDailyBoundariesJST(today);
      if (at < start.getTime() + RAID_SLEEP_HOUR * HOUR_MS) return 'night';
      return activeUse(data, uid, 'sleep', end.getTime()) ? 'active' : null;
    }
    case 'cheatday':
      // 2倍の時間が、0ptの時間と同じだけは残るときに使える（使うと損になるのを防ぐ）
      if (at + 2 * RAID_CHEAT_REST_HOURS * HOUR_MS > raidEndAt()) return 'late';
      return cheatAt(data, uid, at) ? 'active' : null;
    case 'massage':
      return null;
    default:
      return activeUse(data, uid, item, at) ? 'active' : null;
  }
}

/** その種目のプロテインが効いているか。 */
export function proteinOn(
  data: RaidItemsData,
  uid: string,
  slot: FreeRaidSlotId,
  at: number,
): boolean {
  return !!data[uid]?.uses.some((u) => u.item === 'protein' && u.slot === slot && isOn(u, at));
}

/** 差し入れが効いているとき、最初に使った人（いなければ null）。 */
export function snackOn(data: RaidItemsData, at: number): string | null {
  const hits = Object.entries(data).flatMap(([uid, m]) =>
    m.uses.filter((u) => u.item === 'snack' && isOn(u, at)).map((u) => ({ uid, at: u.at })),
  );
  return hits.sort((a, b) => a.at - b.at)[0]?.uid || null;
}

/** 早寝が効く日か。効くのはその日の最初の攻撃だけなので、最初かどうかは呼ぶ側が確かめる。 */
export function sleepOn(data: RaidItemsData, uid: string, at: number): boolean {
  return !!activeUse(data, uid, 'sleep', at);
}

export interface RaidCheat {
  /** rest は0pt、boost は2倍の時間 */
  phase: 'rest' | 'boost';
  /** その時間が終わる時刻 */
  until: number;
}

/** at の時点の、その人のチートデイ（効いていなければ null）。 */
export function cheatAt(data: RaidItemsData, uid: string, at: number): RaidCheat | null {
  const u = activeUse(data, uid, 'cheatday', at);
  if (!u) return null;
  const restEnd = u.at + RAID_CHEAT_REST_HOURS * HOUR_MS;
  return at < restEnd
    ? { phase: 'rest', until: restEnd }
    : { phase: 'boost', until: effectSpan(u).until };
}

/** その攻撃に付く、アイテムの倍率。早寝だけは、最初の攻撃かどうかで決まるので入れない。 */
export function itemBonus(
  data: RaidItemsData,
  uid: string,
  slot: FreeRaidSlotId,
  at: number,
): number {
  const cheat = cheatAt(data, uid, at);
  if (cheat?.phase === 'rest') return 0;
  return (
    (proteinOn(data, uid, slot, at) ? RAID_PROTEIN_BONUS : 1) *
    (snackOn(data, at) ? RAID_SNACK_BONUS : 1) *
    (activeUse(data, uid, 'water', at) ? RAID_WATER_BONUS : 1) *
    (activeUse(data, uid, 'creatine', at) ? RAID_CREATINE_BONUS : 1) *
    (cheat ? RAID_CHEAT_BONUS : 1)
  );
}

/** いま効いている自分のアイテムと、効き終わる時刻（プロテインは種目ごと、早寝は使った夜から）。 */
export function activeItems(
  data: RaidItemsData,
  uid: string,
  at: number,
): { item: RaidItemId; slot: FreeRaidSlotId | null; from: number; until: number }[] {
  return (data[uid]?.uses || [])
    .map((u) => ({ item: u.item, slot: u.slot, at: u.at, ...effectSpan(u) }))
    .filter((u) => u.at <= at && at < u.until);
}

/** from より後、until までに、その種目へストレッチを使ったか。 */
export function massagedBetween(
  data: RaidItemsData,
  uid: string,
  slot: FreeRaidSlotId,
  from: number,
  until = Infinity,
): boolean {
  return !!data[uid]?.uses.some(
    (u) => u.item === 'massage' && u.slot === slot && u.at > from && u.at <= until,
  );
}
