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
// =====================================================================
import { getDailyDateKeyJST } from './daily-mission';
import type { FreeRaidSlotId } from './free-raid';

/** 設定の置き場所（settings_free/）。個人倍率などの free_raid とは分ける */
export const RAID_ITEMS_DOC = 'free_raid_items';
/** ガチャ1回のコイン */
export const RAID_GACHA_COST = 2;
/** ガチャを引けるようになる時刻（JST）と、その表示 */
export const RAID_GACHA_OPEN_AT = new Date('2026-12-28T07:00:00+09:00').getTime();
export const RAID_GACHA_OPEN_LABEL = '12/28 朝7:00';
/** プロテインと差し入れの倍率。使った時から、その日の24:00まで */
export const RAID_PROTEIN_BONUS = 1.1;
export const RAID_SNACK_BONUS = 1.1;

export type RaidItemId = 'protein' | 'massage' | 'snack';

/** 景品のランク。後ろほど出にくく、引いたときの演出が豪華になる */
export type RaidRank = 'N' | 'R' | 'SR' | 'SSR';
export const RAID_RANKS: RaidRank[] = ['N', 'R', 'SR', 'SSR'];

export interface RaidItem {
  id: RaidItemId;
  label: string;
  icon: string;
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
    icon: 'fa-bottle-water',
    effect: `自分の1種目が、使った日の間 ${RAID_PROTEIN_BONUS}倍`,
    needsSlot: true,
    rank: 'N',
    chance: 45,
  },
  {
    id: 'massage',
    label: 'マッサージ',
    icon: 'fa-hands',
    effect: '自分の1種目のリキャストを、すぐ元どおりに',
    needsSlot: true,
    rank: 'R',
    chance: 20,
  },
  {
    id: 'snack',
    label: '差し入れ',
    icon: 'fa-gift',
    effect: `全員のダメージが、使った日の間 ${RAID_SNACK_BONUS}倍`,
    needsSlot: false,
    rank: 'SR',
    chance: 10,
  },
];
/** 称号と金の称号が出る確率（%）。それぞれ、まだ持っていないものから出る */
export const RAID_TITLE_CHANCE = 17;
export const RAID_GOLD_TITLE_CHANCE = 8;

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
  early: `ガチャは${RAID_GACHA_OPEN_LABEL}に解禁です`,
  stale: 'ほかの画面で先に操作されていました。最新の状態を読み直しました',
  coins: 'コインが足りません',
  none: 'そのアイテムを持っていません',
  active: 'もう効いています',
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

/** いま使ってよいか。同じ効き目は重ならないので、効いている間は断って無駄にしない。 */
export function checkUse(
  data: RaidItemsData,
  uid: string,
  n: number,
  item: RaidItemId,
  slot: FreeRaidSlotId | null,
  dateKey: string,
): RaidItemError | null {
  const mine = data[uid] || emptyRaidItems();
  if (mine.nextUse !== n) return 'stale';
  if (itemCount(mine, item) <= 0) return 'none';
  if (item === 'protein' && slot && proteinOn(data, uid, slot, dateKey)) return 'active';
  if (item === 'snack' && snackOn(data, dateKey)) return 'active';
  return null;
}

const usedOn = (u: RaidUse, dateKey: string, until: number) =>
  u.at <= until && getDailyDateKeyJST(new Date(u.at)) === dateKey;

/** その日のうち、until より前にプロテインを使ったか。 */
export function proteinOn(
  data: RaidItemsData,
  uid: string,
  slot: FreeRaidSlotId,
  dateKey: string,
  until = Infinity,
): boolean {
  return !!data[uid]?.uses.some(
    (u) => u.item === 'protein' && u.slot === slot && usedOn(u, dateKey, until),
  );
}

/** その日のうち、until より前に差し入れを使った人（いなければ null）。 */
export function snackOn(
  data: RaidItemsData,
  dateKey: string,
  until = Infinity,
): string | null {
  const hits = Object.entries(data).flatMap(([uid, m]) =>
    m.uses
      .filter((u) => u.item === 'snack' && usedOn(u, dateKey, until))
      .map((u) => ({ uid, at: u.at })),
  );
  return hits.sort((a, b) => a.at - b.at)[0]?.uid || null;
}

/** その攻撃に付く、アイテムの倍率。 */
export function itemBonus(
  data: RaidItemsData,
  uid: string,
  slot: FreeRaidSlotId,
  dateKey: string,
  until = Infinity,
): number {
  return (
    (proteinOn(data, uid, slot, dateKey, until) ? RAID_PROTEIN_BONUS : 1) *
    (snackOn(data, dateKey, until) ? RAID_SNACK_BONUS : 1)
  );
}

/** from より後、until までに、その種目へマッサージを使ったか。 */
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
