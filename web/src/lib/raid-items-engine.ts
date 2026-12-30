// 年末年始レイドのガチャとアイテムの Firestore 読み書き。判定は raid-items.ts の純粋関数で行う。
import { doc, getDoc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { FREE_RAID_SLOTS, type FreeRaidSlotId } from './free-raid';
import {
  RAID_ITEMS_DOC,
  RAID_ITEM_ERRORS,
  checkPull,
  checkUse,
  drawPrize,
  emptyRaidItems,
  ownedTitles,
  sanitizeRaidItems,
  type RaidItemError,
  type RaidItemId,
  type RaidItemsData,
  type RaidPrize,
} from './raid-items';

const SLOT_IDS = FREE_RAID_SLOTS.map((s) => s.id);
const itemsRef = () => doc(db, 'settings_free', RAID_ITEMS_DOC);

/** 画面にそのまま出せる理由つきの失敗。 */
export class RaidItemRefused extends Error {
  constructor(reason: RaidItemError) {
    super(RAID_ITEM_ERRORS[reason]);
  }
}

/** 失敗したときに画面へ出す文。unsure は、済んだかどうか分からないときの確かめ方。 */
export function raidItemFailure(e: unknown, unsure: string): string {
  if (e instanceof RaidItemRefused) return e.message;
  // 無料枠（1日の読み取り件数）を使い切ったとき。サーバーを読めないので、保存まで進んでいない
  if ((e as { code?: string } | null)?.code === 'resource-exhausted') {
    return '今日の通信量の上限に達しています。夕方5時ごろに戻ります';
  }
  return `通信がうまくいきませんでした。${unsure}`;
}

/** 読めないまま続けると人によって違う点が見えるので、一度読めた値があればそれで続ける。 */
let last: RaidItemsData | null = null;
export async function loadRaidItems(): Promise<RaidItemsData> {
  try {
    const snap = await getDoc(itemsRef());
    last = sanitizeRaidItems(snap.exists() ? snap.data() : null, SLOT_IDS);
  } catch (e) {
    if (!last) throw e;
    console.warn('[年末年始レイド] アイテムを読み直せませんでした（前回の値で続行）:', e);
  }
  return last;
}

const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/**
 * ガチャを1回引く。中身は演出の前に決めて保存するので、途中で閉じても無くならない。
 * 番号とコインは、書き込む瞬間の記録でもう一度確かめる。
 */
export async function pullRaidGacha(
  userId: string,
  n: number,
  earned: number,
): Promise<RaidPrize> {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(itemsRef());
    const data = sanitizeRaidItems(snap.exists() ? snap.data() : null, SLOT_IDS);
    const mine = data[userId] || emptyRaidItems();
    const refused = checkPull(mine, n, earned, Date.now());
    if (refused) throw new RaidItemRefused(refused);
    const prize = drawPrize(ownedTitles(mine), secureRandom);
    tx.set(
      itemsRef(),
      { members: { [userId]: { pulls: { [n]: { prize, at: serverTimestamp() } } } } },
      { merge: true },
    );
    return prize;
  });
}

/** アイテムを1つ使う。 */
export async function spendRaidItem(
  userId: string,
  n: number,
  item: RaidItemId,
  slot: FreeRaidSlotId | null,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(itemsRef());
    const data = sanitizeRaidItems(snap.exists() ? snap.data() : null, SLOT_IDS);
    const refused = checkUse(data, userId, n, item, slot, Date.now());
    if (refused) throw new RaidItemRefused(refused);
    tx.set(
      itemsRef(),
      { members: { [userId]: { uses: { [n]: { item, slot, at: serverTimestamp() } } } } },
      { merge: true },
    );
  });
}

/** 名前に付ける称号を替える（null で外す）。 */
export async function setRaidTitle(userId: string, title: string | null): Promise<void> {
  await setDoc(itemsRef(), { members: { [userId]: { title } } }, { merge: true });
}
