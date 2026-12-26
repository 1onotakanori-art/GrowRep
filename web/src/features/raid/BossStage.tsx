import { useEffect, useState } from 'react';
import {
  BOSS_FORM_LABEL,
  FREE_RAID_BOSS_NAME,
  FREE_RAID_LABEL,
  bossForm,
  formatPoints,
  freeRaidChainAt,
  freeRaidHpAt,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyDateLabel } from '../../lib/daily-mission';
import BossArt, { hasDefeatedPicture, hasPose, type BossPose } from './BossArt';
import styles from './FreeRaid.module.css';

/** 投稿した直後の一撃。id が変わるたびに演出をやり直す。 */
export interface Hit {
  id: number;
  points: number;
  /** 連鎖攻撃になったか */
  chain?: boolean;
}

const DAMAGE_MS = 900;
const RECOVERY_MS = 2600;

/** ボスの舞台: 名前、体力、絵。連鎖の様子は体力の数字の左に出す（縦の場所を取らない）。 */
export default function BossStage({
  state,
  now,
  hit,
}: {
  state: FreeRaidState;
  now: number;
  hit: Hit | null;
}) {
  const hp = freeRaidHpAt(state, now);
  const form = bossForm(hp, state.goal);

  const [pose, setPose] = useState<BossPose>('stand');
  useEffect(() => {
    if (pose === 'stand') return;
    const id = window.setTimeout(
      () => setPose('stand'),
      pose === 'damage' ? DAMAGE_MS : RECOVERY_MS,
    );
    return () => window.clearTimeout(id);
  }, [pose, hit?.id]);
  useEffect(() => {
    if (hit) setPose('damage');
  }, [hit]);
  // 体力が戻るたび（開いた直後と1分ごと）に、プロテインを飲む絵を少しだけ見せる
  const healing = form !== 0 && hp < state.goal;
  useEffect(() => {
    if (!healing) return;
    const id = window.setTimeout(() => setPose('recovery'), 1500);
    return () => window.clearTimeout(id);
  }, [healing, now]);
  const width = `${(hp / state.goal) * 100}%`;
  const chain = freeRaidChainAt(state, now);
  const chainLeft = chain ? Math.max(1, Math.ceil((chain.until - now) / 60000)) : 0;

  return (
    <div>
      <div className={styles.stageLabel}>
        <span>{FREE_RAID_LABEL}</span>
        <span>
          {formatDailyDateLabel(state.dateKey)}・{state.day}日目 / {state.dayCount}日
        </span>
      </div>
      <div className={styles.bossHead}>
        <span className={styles.bossName}>{FREE_RAID_BOSS_NAME}</span>
        <span className={styles.bossMood}>{BOSS_FORM_LABEL[form]}</span>
      </div>
      <div className={styles.hpBar}>
        <span className={styles.hpGhost} style={{ width }} />
        <span className={styles.hpFill} style={{ width }} />
      </div>
      <div className={styles.hpText}>
        <span className={chain?.on ? styles.chainOn : undefined}>
          {state.cleared
            ? state.finisher && `とどめ: ${state.finisher}`
            : chain &&
              (chain.on
                ? `連鎖攻撃中（あと${chainLeft}分）`
                : `あと${chain.need}人で連鎖（${chainLeft}分以内）`)}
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
            form={form}
            pose={hasPose(form, pose) ? pose : 'stand'}
            className={`${styles.boss} ${
              form !== 0 ? styles.bossIdle : hasDefeatedPicture ? '' : styles.bossDown
            }`}
          />
        </div>
        {hit && (
          <span key={`d${hit.id}`} className={styles.damage}>
            {hit.chain && <small>連鎖攻撃</small>}-{formatPoints(hit.points)}
          </span>
        )}
      </div>
    </div>
  );
}
