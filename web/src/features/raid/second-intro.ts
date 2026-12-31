import { useCallback, useState } from 'react';
import type { FreeRaidState } from '../../lib/free-raid';

/**
 * 第二形態が出てくる演出を、この端末で見たか。
 * 端末の中だけに残す（Firestore に書くと、全員ぶんの読み書きが増える）。
 * そのため、別の端末で開けば、そこでももう1回流れる。
 */
const SEEN_KEY = 'growrep_raid_second_seen';
let closed: boolean | null = null;
const isClosed = () => (closed ??= localStorage.getItem(SEEN_KEY) === '1');

/** 第二形態が出ていて、演出をまだ見終えていないか。ほかの演出は、これが終わるまで待つ。 */
export function isSecondIntroPending(state: FreeRaidState | null): state is FreeRaidState {
  return !!state && state.round === 2 && !isClosed();
}

export function useSecondIntro(state: FreeRaidState | null) {
  const [, redraw] = useState(0);
  const markSeen = useCallback(() => localStorage.setItem(SEEN_KEY, '1'), []);
  const finish = useCallback(() => {
    localStorage.setItem(SEEN_KEY, '1');
    closed = true;
    redraw((n) => n + 1);
  }, []);
  return { pending: isSecondIntroPending(state), markSeen, finish };
}
