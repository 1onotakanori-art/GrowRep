import {
  FREE_RAID_CHAIN_MEMBERS,
  type FreeRaidChainStatus,
} from '../../lib/free-raid';
import styles from './FreeRaid.module.css';

/** 時間の表示（180 → 3時間、80 → 1時間20分、45 → 45分）。 */
export function formatSpan(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h ? `${h}時間` : ''}${m || !h ? `${m}分` : ''}`;
}

/** 連鎖攻撃までの判定。攻撃した人数ぶん丸が灯り、そろうと発動する。残り時間は、右下の「連鎖攻撃」の印と同じ行。 */
export default function ChainMeter({
  chain,
  now,
  minutes,
}: {
  chain: FreeRaidChainStatus;
  now: number;
  minutes: number;
}) {
  const left =
    chain.until === null
      ? ''
      : `残り${formatSpan(Math.max(1, Math.ceil((chain.until - now) / 60000)))}`;
  return (
    <span className={`${styles.chain} ${chain.on ? styles.chainOn : ''}`}>
      <span className={styles.chainRow}>
        連鎖
        <span className={styles.chainDots} aria-hidden="true">
          {Array.from({ length: FREE_RAID_CHAIN_MEMBERS }, (_, i) => (
            <i
              key={i}
              className={
                i < chain.raiders
                  ? styles.dotOn
                  : chain.mine && i === chain.raiders
                    ? styles.dotNext
                    : undefined
              }
            />
          ))}
        </span>
        {left && !chain.on && (
          <span className={styles.chainNeed}>あと{chain.need}人</span>
        )}
      </span>
      <span className={styles.chainTime}>
        {left || `${formatSpan(minutes)}に${FREE_RAID_CHAIN_MEMBERS}人で発動`}
      </span>
    </span>
  );
}
