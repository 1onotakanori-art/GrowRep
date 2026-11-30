// =====================================================================
// 種目の作成者名（表示用）
//
// 種目には作成者の uid（createdBy）と、作成時点のユーザー名（createdByName）が
// 保存されている。ユーザー名は後から変えられるので、いまのユーザー一覧に
// その人がいれば最新の名前を使い、いなければ保存時の名前に戻る。
// =====================================================================
import type { FreeExercise, UserData } from './types';

/** 名前が分からない時に保存されている値。表示しない */
const UNKNOWN_NAMES = new Set(['', 'Unknown']);

/** 種目の作成者名。分からなければ null（作成者の表示を出さない）。 */
export function exerciseCreatorName(
  ex: Pick<FreeExercise, 'createdBy' | 'createdByName'> | null | undefined,
  usersMap: Record<string, Pick<UserData, 'userName'> | undefined>,
): string | null {
  if (!ex) return null;
  const current = ex.createdBy ? usersMap[ex.createdBy]?.userName?.trim() : '';
  if (current) return current;
  const saved = ex.createdByName?.trim() || '';
  return UNKNOWN_NAMES.has(saved) ? null : saved;
}
