import type { Mode } from './types';

const MODES: readonly string[] = ['free', 'weekly', 'raid', 'dropset'];

/**
 * アプリを開いたときのモード。前回最後に使っていたモードで開く。
 *
 * last: 最後に使っていたモード
 * old:  レイドを覚えていなかった版の控え（レイドの前に使っていたモードが残っている）
 * raidDay: 年末年始レイドの期間中か
 */
export function initialMode(
  last: string | null,
  old: string | null,
  raidDay: boolean,
): Mode {
  // レイドは期間中だけのモード。終わったら、何日も前のモードには戻さずフリーで開く
  if (last === 'raid') return raidDay ? 'raid' : 'free';
  if (last !== null && MODES.includes(last)) return last as Mode;
  // 期間中の古い控えは、レイドの前のモードのことがあって当てにならない。最初の1回はレイドで開く
  if (raidDay) return 'raid';
  return old === 'weekly' || old === 'dropset' ? old : 'free';
}
