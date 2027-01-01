import { useCallback, useState } from 'react';
import type { FreeRaidRound, FreeRaidState } from '../../lib/free-raid';
import { isShadow } from './LaterBossArt';

/**
 * 次の形態が出てくる演出を、この端末で見たか。
 * 端末の中だけに残す（Firestore に書くと、全員ぶんの読み書きが増える）。
 * そのため、別の端末で開けば、そこでももう1回流れる。
 * 影の姿で見た人にも、絵が届いたら本当の姿でもう1回流す。
 */
function seenKey(round: FreeRaidRound): string {
  if (round === 2) return 'growrep_raid_second_seen';
  return `growrep_raid_form${round}_${round !== 1 && isShadow(round) ? 'shadow_' : ''}seen`;
}
const closed: Record<string, boolean | undefined> = {};
const isClosed = (key: string) => (closed[key] ??= localStorage.getItem(key) === '1');

/** 次の形態が出ていて、演出をまだ見終えていないか。ほかの演出は、これが終わるまで待つ。 */
export function isIntroPending(state: FreeRaidState | null): state is FreeRaidState {
  return !!state && state.round !== 1 && !isClosed(seenKey(state.round));
}

export function useBossIntro(state: FreeRaidState | null) {
  const [, redraw] = useState(0);
  const key = seenKey(state?.round ?? 2);
  const markSeen = useCallback(() => localStorage.setItem(key, '1'), [key]);
  const finish = useCallback(() => {
    localStorage.setItem(key, '1');
    closed[key] = true;
    redraw((n) => n + 1);
  }, [key]);
  return { pending: isIntroPending(state), markSeen, finish };
}
