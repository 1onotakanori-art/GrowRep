// 年末年始レイドの下見（URL に ?raidPreview=1、開始前だけ）。
// 本番と同じ画面・同じ計算で、投稿だけをこの端末の中の練習用の記録に置き換える。
// Firestore には一切書かない。読み込み直すと最初に戻る。
import {
  defaultFreeRaidConfig,
  freeRaidStartAt,
  resolveFreeRaidExercises,
  type FreeRaidConfig,
  type FreeRaidPost,
} from './free-raid';
import { getDailyDateKeyJST } from './daily-mission';
import type { FreeExerciseMap, UserData } from './types';

const HOUR_MS = 60 * 60 * 1000;
/** 練習で出てくる仲間。実在のメンバーの名前は使わない */
const FRIENDS: Record<string, Pick<UserData, 'userName'>> = {
  preview_a: { userName: '仲間A（練習）' },
  preview_b: { userName: '仲間B（練習）' },
  preview_c: { userName: '助っ人（練習）' },
};

export type PreviewAction = 'friends' | 'big' | 'sleep' | 'before' | 'reset';

let config: FreeRaidConfig = defaultFreeRaidConfig();
let posts: FreeRaidPost[] = [];
/** 下見の中の時計の進み（ミリ秒）。開始の1時間後から始める */
let skipped = HOUR_MS;
let openedAt = Date.now();
let beforeStart = false;

export function isPreviewRequested(): boolean {
  return new URLSearchParams(window.location.search).get('raidPreview') === '1';
}

/** 下見の中の現在時刻。 */
export function previewNow(): Date {
  const start = freeRaidStartAt().getTime();
  if (beforeStart) return new Date(start - HOUR_MS);
  return new Date(start + skipped + (Date.now() - openedAt));
}

/** 練習の投稿を足す。 */
export function addPreviewPosts(userId: string, exerciseType: string, values: number[]) {
  const date = previewNow();
  values.forEach((value) => posts.push({ userId, exerciseType, value, date }));
}

/** 下見のボタン。ダメージを与えるものは、そのおおよその点を返す。 */
export function runPreviewAction(
  action: PreviewAction,
  freeExercises: FreeExerciseMap,
): number {
  const keys = resolveFreeRaidExercises(freeExercises, config);
  // 開始前の画面のまま攻撃を押したら、始まった後の画面に進める
  if (action === 'friends' || action === 'big') beforeStart = false;
  if (action === 'friends') {
    if (keys.dips) addPreviewPosts('preview_a', keys.dips, [20]);
    if (keys.pullup) addPreviewPosts('preview_b', keys.pullup, [10]);
    return 80;
  }
  if (action === 'big') {
    if (keys.squat) addPreviewPosts('preview_c', keys.squat, [2000]);
    return 2000;
  }
  // 期間の終わりは越えない
  if (action === 'sleep') skipped = Math.min(skipped + 8 * HOUR_MS, 8 * 24 * HOUR_MS);
  if (action === 'before') beforeStart = !beforeStart;
  if (action === 'reset') {
    posts = [];
    skipped = HOUR_MS;
    openedAt = Date.now();
    beforeStart = false;
  }
  return 0;
}

/** buildFreeRaidState に渡す中身。設定はボタンの種目を引き当てるためにも覚えておく。 */
export function previewInput(
  usersMap: Record<string, UserData>,
  nextConfig: FreeRaidConfig,
) {
  config = nextConfig;
  const now = previewNow();
  return {
    now,
    config,
    preview: true,
    dateKey: getDailyDateKeyJST(now),
    posts: beforeStart ? [] : [...posts],
    usersMap: { ...usersMap, ...FRIENDS } as Record<string, UserData>,
  };
}
