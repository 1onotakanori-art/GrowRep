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

/**
 * 次に流す演出の形態（無ければ null）。開かないうちに2回続けて倒されていても、
 * 途中を飛ばさず、見ていないものを前から順に流す。
 */
export function pendingIntro(state: FreeRaidState | null): FreeRaidRound | null {
  const rounds: FreeRaidRound[] = [2, 3, 4];
  return rounds.find((r) => !!state && r <= state.round && !isClosed(seenKey(r))) ?? null;
}
/** 見ていない演出が残っているか。ほかの演出は、これが終わるまで待つ。 */
export const isIntroPending = (state: FreeRaidState | null): boolean =>
  pendingIntro(state) !== null;

export function useBossIntro(state: FreeRaidState | null) {
  const [, redraw] = useState(0);
  const round = pendingIntro(state);
  const key = seenKey(round ?? 2);
  const markSeen = useCallback(() => localStorage.setItem(key, '1'), [key]);
  const finish = useCallback(() => {
    localStorage.setItem(key, '1');
    closed[key] = true;
    redraw((n) => n + 1);
  }, [key]);
  return { round, pending: round !== null, markSeen, finish };
}
