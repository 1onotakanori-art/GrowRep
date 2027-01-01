import { useEffect, useState } from 'react';
import {
  FREE_RAID_COIN_DAY,
  FREE_RAID_COIN_KINDS,
  FREE_RAID_COIN_KINDS_GOAL,
  type FreeRaidState,
} from '../../lib/free-raid';
import { SpinningCoin } from './CoinArt';
import styles from './CoinDrop.module.css';

/** 演出の長さ。CSS の coinArc / coinLabel と合わせる */
export const COIN_DROP_MS = 2400;

const COINS = {
  kill: { label: '討伐ボーナス', coin: 0 },
  day: { label: '今日の記録', coin: FREE_RAID_COIN_DAY },
  kinds: { label: `${FREE_RAID_COIN_KINDS_GOAL}種目達成`, coin: FREE_RAID_COIN_KINDS },
};
type CoinKind = keyof typeof COINS;

/** この端末で最後に見せた「日付|もらった種類」 */
const SEEN_KEY = 'growrep_raid_coin_seen';
/** この端末で見せた討伐ボーナスの合計。日付が変わってから開いた人にも1回見せる */
const KILL_SEEN_KEY = 'growrep_raid_kill_bonus_seen';
const freshKillBonus = ({ coins }: FreeRaidState): number =>
  Math.max(0, coins.killBonus - Number(localStorage.getItem(KILL_SEEN_KEY)));

const earnedToday = ({ coins }: FreeRaidState): CoinKind[] => [
  ...(coins.todayDone ? (['day'] as const) : []),
  ...(coins.kindsDone ? (['kinds'] as const) : []),
];
const stampOf = (state: FreeRaidState) => [state.dateKey, ...earnedToday(state)].join('|');

/** 今日もらったコインのうち、この端末でまだ演出を見せていないもの。 */
export function freshCoins(state: FreeRaidState): CoinKind[] {
  const kill: CoinKind[] = freshKillBonus(state) > 0 ? ['kill'] : [];
  const saved = localStorage.getItem(SEEN_KEY);
  // 初めて開いた端末では、もう持っている毎日のぶんを今さら見せない
  if (saved === null) return kill;
  const [day, ...seen] = saved.split('|');
  return [
    ...kill,
    ...earnedToday(state).filter((k) => day !== state.dateKey || !seen.includes(k)),
  ];
}

/**
 * 記録、種目数、討伐ボーナスのコインをもらった瞬間、ボスからコインが飛び出す。
 * ログインボーナスと違って画面は止めず、何も押さなくても消える。
 */
export default function CoinDrop({ state, delay }: { state: FreeRaidState; delay: number }) {
  const [drop, setDrop] = useState<{ id: string; kinds: CoinKind[]; total: number } | null>(null);
  const stamp = stampOf(state);
  const fresh = freshCoins(state).join('|');
  const { killBonus } = state.coins;

  useEffect(() => {
    if (!fresh) {
      if (localStorage.getItem(SEEN_KEY) === null) localStorage.setItem(SEEN_KEY, stamp);
      return;
    }
    const id = window.setTimeout(() => {
      const kinds = fresh.split('|') as CoinKind[];
      const total = kinds.reduce((n, k) => n + COINS[k].coin, freshKillBonus(state));
      localStorage.setItem(SEEN_KEY, stamp);
      localStorage.setItem(KILL_SEEN_KEY, String(killBonus));
      setDrop({ id: `${stamp}|${killBonus}`, kinds, total });
    }, delay);
    return () => window.clearTimeout(id);
  }, [stamp, fresh, killBonus, delay]);
  useEffect(() => {
    if (!drop) return;
    const id = window.setTimeout(() => setDrop(null), COIN_DROP_MS);
    return () => window.clearTimeout(id);
  }, [drop]);

  if (!drop) return null;
  return (
    <div key={drop.id} className={styles.drop} role="status">
      <span className={styles.arc}>
        <SpinningCoin className={styles.coin} />
      </span>
      <span className={styles.label}>
        {drop.kinds.map((k) => COINS[k].label).join('・')}
        <strong>コイン +{drop.total}枚</strong>
      </span>
    </div>
  );
}
