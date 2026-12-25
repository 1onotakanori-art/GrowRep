// デイリーの「複数セットまとめて入力」の純粋ロジック。
// 入力された回数はセットごとに普通の投稿として1件ずつ保存する（まとまりの情報は持たない）。
// そのため集計側（当日合計・ベスト・ピーク）は何も変わらない。

/** 一度に入れられるセット数の上限 */
export const MULTI_SET_MAX = 10;
/** 1セットあたりの回数の上限（単発投稿と同じ） */
export const MULTI_SET_VALUE_MAX = 10000;
/** 回数を足し引きするボタン（1回の押下で動く数） */
export const MULTI_SET_STEPS = [-1, 1, 5, 10];

/** ボタンを押したあとの回数。0より下にも、1セットの上限より上にもしない。 */
export function stepSetValue(value: number, step: number): number {
  return Math.min(MULTI_SET_VALUE_MAX, Math.max(0, value + step));
}

/**
 * 入力欄の文字列を投稿する回数の配列にする。空欄と0は捨てる。
 * 整数でない・負・上限超えが1つでもあれば error を返す。
 */
export function collectSetValues(
  raw: string[],
): { values: number[]; error: string | null } {
  const values: number[] = [];
  for (const s of raw) {
    const t = s.trim();
    if (t === '') continue;
    if (!/^\d+$/.test(t)) return { values: [], error: 'invalid' };
    const n = parseInt(t, 10);
    if (n === 0) continue;
    if (n > MULTI_SET_VALUE_MAX) return { values: [], error: 'invalid' };
    values.push(n);
  }
  if (values.length === 0) return { values, error: 'empty' };
  if (values.length > MULTI_SET_MAX) return { values: [], error: 'too-many' };
  return { values, error: null };
}

/** 数の配列の合計 */
export function sumSetValues(values: number[]): number {
  return values.reduce((s, v) => s + v, 0);
}
