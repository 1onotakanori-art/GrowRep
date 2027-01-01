// 年末年始レイドの Firestore 読み込み。集計は free-raid.ts の純粋関数で行う。
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { countPosts, readClosedPosts } from './cheap-posts';
import { getDailyBoundariesJST, getDailyDateKeyJST } from './daily-mission';
import {
  FREE_RAID_CONFIG_DOC,
  FREE_RAID_END_DATE_KEY,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidEndAt,
  freeRaidStartAt,
  isFreeRaidDay,
  resolveFreeRaidExercises,
  sanitizeFreeRaidConfig,
  type FreeRaidConfig,
  type FreeRaidPost,
  type FreeRaidState,
} from './free-raid';
import { isPreviewRequested, previewInput } from './free-raid-preview';
import { loadRaidItems } from './raid-items-engine';
import { readRaidResult } from './raid-result';
import type { FreeExerciseMap, Post, UserData } from './types';

/**
 * 設定（個人倍率・体力）を読む。読めないまま既定の 1.0 倍で点を出すと
 * 人によって違う合計が見えるので、一度読めた値があればそれで続ける。
 */
let lastConfig: FreeRaidConfig | null = null;
async function loadFreeRaidConfig(): Promise<FreeRaidConfig> {
  try {
    const snap = await getDoc(doc(db, 'settings_free', FREE_RAID_CONFIG_DOC));
    lastConfig = snap.exists()
      ? sanitizeFreeRaidConfig(snap.data())
      : defaultFreeRaidConfig();
  } catch (e) {
    if (!lastConfig) throw e;
    console.warn('[年末年始レイド] 設定を読み直せませんでした（前回の値で続行）:', e);
  }
  return lastConfig as FreeRaidConfig;
}

/** 終わった後に、全員の記録をまとめて置く場所 */
const FREE_RAID_RESULT_DOC = 'free_raid_result';

async function fetchPosts(start: Date, end: Date): Promise<FreeRaidPost[]> {
  const snap = await getDocs(
    query(
      collection(db, 'posts_free'),
      where('timestamp', '>=', Timestamp.fromDate(start)),
      where('timestamp', '<', Timestamp.fromDate(end)),
    ),
  );
  return toRaidPosts(snap.docs.map((d) => d.data() as Post));
}

function toRaidPosts(posts: Post[]): FreeRaidPost[] {
  return posts
    .map((p) => ({
      userId: p.userId,
      exerciseType: p.exerciseType,
      value: Number(p.value) || 0,
      date: p.timestamp?.toDate?.() as Date,
    }))
    .filter((p) => !!p.date);
}

/**
 * 昨日までの投稿の控え。期間が進むほど件数が増えるので、投稿や更新のたびに
 * 全部読み直さず、今日ぶんだけを取り直す（Firestore の読み取り回数を抑える）。
 */
const PAST_CACHE_MS = 10 * 60 * 1000;
let past: { dateKey: string; at: number; posts: FreeRaidPost[] } | null = null;

async function loadPosts(dateKey: string): Promise<FreeRaidPost[]> {
  const from = freeRaidStartAt();
  const last =
    dateKey > FREE_RAID_END_DATE_KEY ? FREE_RAID_END_DATE_KEY : dateKey;
  const today = getDailyBoundariesJST(last);
  const fresh = past && past.dateKey === last && Date.now() - past.at < PAST_CACHE_MS;
  const [before, current] = await Promise.all([
    fresh && past
      ? past.posts
      : from < today.start
        ? readClosedPosts(from, today.start).then(toRaidPosts)
        : Promise.resolve([]),
    // 終わった後はもう増えないので、最終日のぶんも端末の控えで済ませる
    Date.now() >= freeRaidEndAt()
      ? readClosedPosts(today.start, today.end).then(toRaidPosts)
      : fetchPosts(today.start, today.end),
  ]);
  if (!fresh) past = { dateKey: last, at: Date.now(), posts: before };
  return [...before, ...current];
}

/** 終わった後の投稿。全員ぶんを1つにまとめたデータから読む（raid-result.ts）。 */
function loadResultPosts(): Promise<FreeRaidPost[]> {
  const ref = doc(db, 'settings_free', FREE_RAID_RESULT_DOC);
  return readRaidResult({
    saved: async () => (await getDoc(ref)).data(),
    count: () => countPosts(freeRaidStartAt(), new Date(freeRaidEndAt())),
    posts: () => loadPosts(FREE_RAID_END_DATE_KEY),
    save: (packed) => setDoc(ref, packed),
  });
}

/**
 * 年末年始レイドの状態。期間外は null。
 * includeFinished を渡すと、終了後も最終日時点の結果を返す（得点の画面用）。
 */
export async function loadFreeRaidState(
  userId: string,
  freeExercises: FreeExerciseMap,
  usersMap: Record<string, UserData>,
  now: Date = new Date(),
  includeFinished = false,
): Promise<FreeRaidState | null> {
  const todayKey = getDailyDateKeyJST(now);
  const finished = todayKey > FREE_RAID_END_DATE_KEY;
  const notYet = now < freeRaidStartAt();
  if (notYet && isPreviewRequested()) {
    const config = await loadFreeRaidConfig();
    return buildFreeRaidState({
      ...previewInput(usersMap, config),
      userId,
      exercises: resolveFreeRaidExercises(freeExercises, config),
    });
  }
  if (!isFreeRaidDay(todayKey) && !(finished && includeFinished)) {
    return null;
  }
  const dateKey = finished ? FREE_RAID_END_DATE_KEY : todayKey;
  const [config, items, posts] = await Promise.all([
    loadFreeRaidConfig(),
    loadRaidItems(),
    notYet ? Promise.resolve([]) : finished ? loadResultPosts() : loadPosts(dateKey),
  ]);
  return buildFreeRaidState({
    dateKey,
    userId,
    config,
    exercises: resolveFreeRaidExercises(freeExercises, config),
    posts,
    usersMap,
    items,
    // 終了後は最終日の終わりの体力で止める
    now: finished ? getDailyBoundariesJST(dateKey).end : now,
  });
}
