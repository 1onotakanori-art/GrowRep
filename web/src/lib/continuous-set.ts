// =====================================================================
// 連続種目のセット集計 — 純粋ロジック
//
// 「連続種目」タグの付いた種目が週の種目に2つ以上ある週は、その種目だけを
// 個別のベストではなく「通しでやった1周（セット）」で採点する。
// 例: 4min連続（スクワット → 懸垂 → レッグレイズ → 腕立て）
//
// - 1周の記録は投稿が種目ごとに1件のまま、共通の setId でまとめる
//   （旧版や個別投稿で setId が無いものは、最初の投稿から10分以内をまとめる）
// - %の基準（100%）は、採用されたセットの中での種目ごとの最高
// - 採用するのは、その人の週の合計がいちばん高くなるセット。足りない種目は0点
// - 連続種目でない種目は今までどおり週のベスト
//
// ⚠️ 旧版 app.js と analytics/continuous-set.js に同じ処理のミラーがある。
//    3か所の結果が一致することを __tests__/continuous-set.test.ts で確かめている。
// =====================================================================
import type { FreeExerciseMap } from './types';

export const CONTINUOUS_TAG = '連続種目';
/** この数以上の連続種目がある週だけセットで採点する */
export const CONTINUOUS_MIN_KEYS = 2;
/** setId の無い投稿を1セットとみなす時間（最初の投稿から） */
export const CONTINUOUS_WINDOW_MS = 10 * 60 * 1000;
/**
 * これより前に始まった週は従来の集計のまま（2026-12-20 17:00 JST 開始の週から）。
 * あとから種目にタグを付けても、終わった週の順位が変わらないようにする。
 */
export const CONTINUOUS_SINCE_MS = Date.UTC(2026, 11, 20, 8, 0, 0);

const TIE_EPSILON = 1e-6;
/** 採用セットと基準を決め直す回数の上限 */
const ADOPT_MAX_ROUNDS = 20;

/**
 * その週にセットで採点する種目キー（週の種目の並び順）。対象が無ければ空。
 * saved は確定済みの週に保存した値。あればタグではなくそれに従う。
 */
export function continuousKeysOf(
  exerciseKeys: string[],
  freeExercises: FreeExerciseMap,
  weekStart: Date | null | undefined,
  saved?: string[] | null,
): string[] {
  if (Array.isArray(saved))
    return exerciseKeys.filter((k) => saved.includes(k));
  if (!weekStart || weekStart.getTime() < CONTINUOUS_SINCE_MS - 60 * 1000)
    return [];
  const keys = exerciseKeys.filter((k) =>
    (freeExercises[k]?.tags || []).includes(CONTINUOUS_TAG),
  );
  return keys.length >= CONTINUOUS_MIN_KEYS ? keys : [];
}

/** まとめる対象の投稿1件 */
export interface SetItem {
  userId: string;
  exerciseType: string;
  value: number;
  /** 投稿時刻（ミリ秒） */
  at: number;
  setId?: string | null;
}

export interface PostGroup<T extends SetItem> {
  userId: string;
  /** 最初の投稿の時刻（ミリ秒） */
  at: number;
  items: T[];
}

/**
 * 連続種目の投稿を1周ごとにまとめる（古い順）。
 * setId があればそれで、無ければ同じ人の「最初の投稿から10分以内」で区切る。
 * 同じ種目がもう一度出てきたら次の周とみなす。
 */
export function groupSetPosts<T extends SetItem>(
  posts: T[],
  keys: string[],
): PostGroup<T>[] {
  const sorted = posts
    .filter((p) => keys.includes(p.exerciseType) && p.value > 0)
    .sort((a, b) => a.at - b.at);
  const groups: PostGroup<T>[] = [];
  const byId: Record<string, PostGroup<T>> = {};
  const open: Record<string, PostGroup<T>> = {};
  sorted.forEach((p) => {
    const id = p.setId ? `${p.userId}/${p.setId}` : null;
    let g = id ? byId[id] : open[p.userId];
    if (
      g &&
      !id &&
      (p.at - g.at > CONTINUOUS_WINDOW_MS ||
        g.items.some((x) => x.exerciseType === p.exerciseType))
    ) {
      g = undefined as unknown as PostGroup<T>;
    }
    if (!g) {
      g = { userId: p.userId, at: p.at, items: [] };
      groups.push(g);
      if (id) byId[id] = g;
      else open[p.userId] = g;
    }
    g.items.push(p);
  });
  return groups;
}

/** 採点済みの1セット */
export interface ScoredSet {
  at: number;
  /** 種目キー → 記録値（やっていない種目は無し） */
  values: Record<string, number>;
  /** このセットを採用したときの週の合計点（ストリーク加点を除く） */
  score: number;
  adopted: boolean;
}

interface AdoptRecord {
  exercises: Record<string, number>;
  sets?: ScoredSet[];
}

/**
 * 種目ごとのベストを入れ終えた records の連続種目を、採用セットの記録に置き換える（破壊的）。
 *
 * 採用セットは100%の基準で決まり、基準は採用セットの記録で決まるので、交互に決め直す。
 * 1. その週の全投稿の最高を仮の基準にして、各自の合計がいちばん高いセットを選ぶ
 * 2. 選んだセットだけから基準を取り直し、選び直す。変わらなくなるまで繰り返す
 * 採用されなかったセットの記録は、だれの得点にも影響しない。
 */
export function adoptContinuousSets(
  records: Record<string, AdoptRecord>,
  posts: SetItem[],
  exerciseKeys: string[],
  continuousKeys: string[],
  isBarbarian: (key: string) => boolean,
  sumScores: (values: number[]) => number,
): void {
  if (continuousKeys.length === 0) return;

  const best: Record<string, number | undefined> = {};
  const setBest = (key: string, values: (number | undefined)[]) => {
    const vals = values.filter((v): v is number => v !== undefined && v > 0);
    best[key] =
      vals.length === 0
        ? undefined
        : isBarbarian(key)
          ? Math.min(...vals)
          : Math.max(...vals);
  };
  // 基準を超える記録は100%で数える（採用されればその記録が基準になるため）
  const pct = (key: string, v: number | undefined): number => {
    if (v === undefined || !(v > 0)) return 0;
    const b = best[key];
    if (b === undefined) return 100;
    return Math.min(1, isBarbarian(key) ? b / v : v / b) * 100;
  };

  const groups = groupSetPosts(posts, continuousKeys);
  const players = Object.entries(records).map(([userId, rec]) => ({
    rec,
    pick: -1,
    sets: groups
      .filter((g) => g.userId === userId)
      .map((g): ScoredSet => {
        const values: Record<string, number> = {};
        g.items.forEach((p) => {
          values[p.exerciseType] = p.value;
        });
        return { at: g.at, values, score: 0, adopted: false };
      }),
  }));

  /** いまの基準で全員のセットを採点し、採用するセットを選ぶ。だれかが変わったら true */
  const choose = (): boolean => {
    let changed = false;
    players.forEach((pl) => {
      let pick = -1;
      let pickSum = 0;
      pl.sets.forEach((s, i) => {
        const pcts = exerciseKeys.map((k) =>
          pct(k, continuousKeys.includes(k) ? s.values[k] : pl.rec.exercises[k]),
        );
        const sum = pcts.reduce((a, b) => a + b, 0);
        s.score = sumScores(pcts);
        const lead = pick < 0 ? 1 : s.score - pl.sets[pick].score;
        // 合計が同じなら全種目の%の和、それも同じなら先に出したセット
        if (
          lead > TIE_EPSILON ||
          (lead > -TIE_EPSILON && sum > pickSum + TIE_EPSILON)
        ) {
          pick = i;
          pickSum = sum;
        }
      });
      if (pick !== pl.pick) changed = true;
      pl.pick = pick;
    });
    return changed;
  };

  exerciseKeys.forEach((key) =>
    setBest(key, players.map((pl) => pl.rec.exercises[key])),
  );
  // ふつうは2〜4回で決まる。決まり切らない組み合わせに備えて回数に上限を置く
  for (let i = 0; i < ADOPT_MAX_ROUNDS && choose(); i++) {
    continuousKeys.forEach((key) =>
      setBest(key, players.map((pl) => pl.sets[pl.pick]?.values[key])),
    );
  }

  players.forEach(({ rec, sets, pick }) => {
    continuousKeys.forEach((k) => {
      delete rec.exercises[k];
    });
    if (pick >= 0) {
      sets[pick].adopted = true;
      Object.assign(rec.exercises, sets[pick].values);
    }
    rec.sets = sets;
  });
}

/**
 * セットの見出しと、中の種目の短い名前。
 * 「4min連続(スクワット)」「4min連続(懸垂)」→ 見出し「4min連続」＋「スクワット」「懸垂」
 */
export function continuousLabels(
  keys: string[],
  freeExercises: FreeExerciseMap,
): { title: string; short: Record<string, string> } {
  const names = keys.map((k) => freeExercises[k]?.name || k);
  const parts = names.map((n) => /^(.+?)\s*[(（](.+)[)）]\s*$/.exec(n));
  const title = parts[0]?.[1];
  const same = !!title && parts.every((m) => m && m[1] === title);
  const short: Record<string, string> = {};
  keys.forEach((k, i) => {
    short[k] = same ? parts[i]![2] : names[i];
  });
  return { title: same ? title! : CONTINUOUS_TAG, short };
}

/** 「火 7:12」（JST）。セットを見分けるための時刻表示 */
export function formatSetTime(at: number): string {
  const d = new Date(at + 9 * 60 * 60 * 1000);
  const w = ['日', '月', '火', '水', '木', '金', '土'][d.getUTCDay()];
  return `${w} ${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
