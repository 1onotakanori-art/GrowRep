import { useEffect, useState } from 'react';
import type { FreeRaidState } from '../../lib/free-raid';

/**
 * 画面を開いたままでも超回復、連鎖、アイテムの残り時間が進むように、1分ごとに替わる現在時刻。
 * 下見は中の時計が実際とずれているので、読み込んだ時刻（asOf）からの経過で数える。
 */
export function useRaidNow(state: FreeRaidState): number {
  const [now, setNow] = useState(state.asOf);
  useEffect(() => {
    const loadedAt = Date.now();
    setNow(state.asOf);
    if (state.cleared || state.waiting) return;
    const id = window.setInterval(
      () => setNow(state.asOf + (Date.now() - loadedAt)),
      60000,
    );
    return () => window.clearInterval(id);
  }, [state]);
  return now;
}
