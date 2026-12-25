import { useEffect, useState } from 'react';
import {
  BOSS_MOOD_LABEL,
  FREE_RAID_BOSS_NAME,
  FREE_RAID_RALLY_BONUS,
  FREE_RAID_RALLY_MEMBERS,
  FREE_RAID_REGEN_PER_HOUR,
  FREE_RAID_WEAK_BONUS,
  bossMood,
  formatPoints,
  freeRaidHpAt,
  type FreeRaidState,
} from '../../lib/free-raid';
import BossArt from './BossArt';
import styles from './FreeRaid.module.css';

/** 投稿した直後の一撃。id が変わるたびに演出をやり直す。 */
export interface Hit {
  id: number;
  points: number;
}

/** ボスの舞台: 名前、体力、絵、今日のルール。 */
export default function BossStage({
  state,
  hit,
}: {
  state: FreeRaidState;
  hit: Hit | null;
}) {
  // 開いたままでも超回復が進むように、1分ごとに描き直す
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (state.cleared || state.preview) return;
    const id = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, [state]);

  const hp = freeRaidHpAt(state, now);
  const mood = bossMood(hp, state.goal);
  const width = `${(hp / state.goal) * 100}%`;
  const { today } = state;

  return (
    <div className={styles.stage}>
      <div className={styles.bossHead}>
        <span className={styles.bossName}>{FREE_RAID_BOSS_NAME}</span>
        <span className={styles.bossMood}>{BOSS_MOOD_LABEL[mood]}</span>
      </div>
      <div className={styles.hpBar}>
        <span className={styles.hpGhost} style={{ width }} />
        <span className={styles.hpFill} style={{ width }} />
      </div>
      <div className={styles.hpText}>
        <span>
          {state.cleared
            ? state.finisher
              ? `とどめ: ${state.finisher}`
              : ''
            : hp < state.goal
              ? `超回復中 +${FREE_RAID_REGEN_PER_HOUR}pt/時`
              : '満タン'}
        </span>
        <span>
          {formatPoints(Math.ceil(hp))} / {formatPoints(state.goal)}pt
        </span>
      </div>

      <div className={styles.bossWrap}>
        <div
          key={hit?.id ?? 'idle'}
          className={hit ? styles.bossHit : undefined}
        >
          <BossArt
            mood={mood}
            className={`${styles.boss} ${mood === 'down' ? '' : styles.bossIdle}`}
          />
        </div>
        {hit && (
          <span key={`d${hit.id}`} className={styles.damage}>
            -{formatPoints(hit.points)}
          </span>
        )}
      </div>

      {!state.cleared && (
        <div className={styles.rules}>
          <span className={styles.ruleOn}>
            <i className="fa-solid fa-crosshairs" /> 今日の弱点 {today.weak.label} ×
            {FREE_RAID_WEAK_BONUS}
          </span>
          <span className={today.rally ? styles.ruleOn : styles.ruleOff}>
            <i className="fa-solid fa-people-group" /> 総攻撃 ×{FREE_RAID_RALLY_BONUS}{' '}
            {today.rally
              ? '発動中'
              : `あと${FREE_RAID_RALLY_MEMBERS - today.raiders}人`}
          </span>
        </div>
      )}
    </div>
  );
}
