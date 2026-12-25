import { useEffect, useState } from 'react';
import {
  BOSS_FORM_LABEL,
  FREE_RAID_BOSS_NAME,
  FREE_RAID_LABEL,
  FREE_RAID_RALLY_BONUS,
  FREE_RAID_RALLY_MEMBERS,
  FREE_RAID_WEAK_BONUS,
  bossForm,
  formatPoints,
  freeRaidHpAt,
  regenPerHourAt,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyDateLabel } from '../../lib/daily-mission';
import BossArt, { hasDefeatedPicture, hasPose, type BossPose } from './BossArt';
import styles from './FreeRaid.module.css';

/** 投稿した直後の一撃。id が変わるたびに演出をやり直す。 */
export interface Hit {
  id: number;
  points: number;
}

const DAMAGE_MS = 900;
const RECOVERY_MS = 2600;

/** ボスの舞台: 名前、体力、絵、今日のルール。 */
export default function BossStage({
  state,
  hit,
}: {
  state: FreeRaidState;
  hit: Hit | null;
}) {
  // 開いたままでも超回復が進むように、1分ごとに描き直す。
  // 下見は中の時計が実際とずれているので、読み込んだ時刻（asOf）からの経過で数える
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
  const { today } = state;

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
        <span>
          {state.cleared
            ? state.finisher
              ? `とどめ: ${state.finisher}`
              : ''
            : hp < state.goal
              ? `超回復中 +${regenPerHourAt(state.regen, now)}pt/時`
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
            form={form}
            pose={hasPose(form, pose) ? pose : 'stand'}
            className={`${styles.boss} ${
              form !== 0 ? styles.bossIdle : hasDefeatedPicture ? '' : styles.bossDown
            }`}
          />
        </div>
        {hit && (
          <span key={`d${hit.id}`} className={styles.damage}>
            -{formatPoints(hit.points)}
          </span>
        )}
        {/* ボスの左右の空きに重ねる（縦の場所を取らない） */}
        {!state.cleared && (
          <>
            <span className={`${styles.rule} ${styles.ruleOn} ${styles.ruleLeft}`}>
              今日の弱点
              <strong>
                {today.weak.command} ×{FREE_RAID_WEAK_BONUS}
              </strong>
            </span>
            <span
              className={`${styles.rule} ${styles.ruleRight} ${today.rally ? styles.ruleOn : styles.ruleOff}`}
            >
              総攻撃 ×{FREE_RAID_RALLY_BONUS}
              <strong>
                {today.rally ? '発動中' : `あと${FREE_RAID_RALLY_MEMBERS - today.raiders}人`}
              </strong>
            </span>
          </>
        )}
      </div>

    </div>
  );
}
