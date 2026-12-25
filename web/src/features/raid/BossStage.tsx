import { useEffect, useState } from 'react';
import {
  BOSS_FORM_LABEL,
  FREE_RAID_BOSS_NAME,
  FREE_RAID_RALLY_BONUS,
  FREE_RAID_RALLY_MEMBERS,
  FREE_RAID_REGEN_PER_HOUR,
  FREE_RAID_WEAK_BONUS,
  bossForm,
  formatPoints,
  freeRaidHpAt,
  type FreeRaidState,
} from '../../lib/free-raid';
import BossArt, { hasDefeatedPicture, hasPose, type BossPose } from './BossArt';
import styles from './FreeRaid.module.css';

/** 投稿した直後の一撃。id が変わるたびに演出をやり直す。 */
export interface Hit {
  id: number;
  points: number;
}

const DAMAGE_MS = 900;
const RECOVERY_MS = 2600;

/** 下見で見られる場面。残り体力の割合で姿が変わる。 */
const DEMO_FORMS = [
  { label: '1', rate: 1 },
  { label: '2', rate: 0.7 },
  { label: '3', rate: 0.5 },
  { label: '4', rate: 0.3 },
  { label: '5', rate: 0.1 },
  { label: '討伐', rate: 0 },
];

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
    if (state.cleared || state.preview || state.waiting) return;
    const id = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, [state]);

  // 下見のときだけ、姿と演出をボタンで切り替えて見られる
  const [demoRate, setDemoRate] = useState(1);
  const [demoHit, setDemoHit] = useState<Hit | null>(null);
  const shownHit = state.preview ? demoHit : hit;

  const hp = state.preview ? state.goal * demoRate : freeRaidHpAt(state, now);
  const form = bossForm(hp, state.goal);

  const [pose, setPose] = useState<BossPose>('stand');
  useEffect(() => {
    if (pose === 'stand') return;
    const id = window.setTimeout(
      () => setPose('stand'),
      pose === 'damage' ? DAMAGE_MS : RECOVERY_MS,
    );
    return () => window.clearTimeout(id);
  }, [pose, shownHit?.id]);
  useEffect(() => {
    if (shownHit) setPose('damage');
  }, [shownHit]);
  // 体力が戻るたび（開いた直後と1分ごと）に、プロテインを飲む絵を少しだけ見せる
  const healing = !state.preview && form !== 0 && hp < state.goal;
  useEffect(() => {
    if (!healing) return;
    const id = window.setTimeout(() => setPose('recovery'), 1500);
    return () => window.clearTimeout(id);
  }, [healing, now]);
  const width = `${(hp / state.goal) * 100}%`;
  const { today } = state;

  return (
    <div className={styles.stage}>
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
              ? `超回復中 +${FREE_RAID_REGEN_PER_HOUR}pt/時`
              : '満タン'}
        </span>
        <span>
          {formatPoints(Math.ceil(hp))} / {formatPoints(state.goal)}pt
        </span>
      </div>

      <div className={styles.bossWrap}>
        <div
          key={shownHit?.id ?? 'idle'}
          className={shownHit ? styles.bossHit : undefined}
        >
          <BossArt
            form={form}
            pose={hasPose(form, pose) ? pose : 'stand'}
            className={`${styles.boss} ${
              form !== 0 ? styles.bossIdle : hasDefeatedPicture ? '' : styles.bossDown
            }`}
          />
        </div>
        {shownHit && (
          <span key={`d${shownHit.id}`} className={styles.damage}>
            -{formatPoints(shownHit.points)}
          </span>
        )}
      </div>

      {state.preview && (
        <div className={styles.demo}>
          <span>姿</span>
          {DEMO_FORMS.map((d) => (
            <button
              key={d.label}
              type="button"
              aria-pressed={demoRate === d.rate}
              onClick={() => {
                setDemoHit(null);
                setPose('stand');
                setDemoRate(d.rate);
              }}
            >
              {d.label}
            </button>
          ))}
          <button
            type="button"
            disabled={form === 0}
            onClick={() => setDemoHit({ id: Date.now(), points: 60 })}
          >
            攻撃
          </button>
          <button
            type="button"
            disabled={form === 0}
            onClick={() => {
              setDemoHit(null);
              setPose('recovery');
            }}
          >
            超回復
          </button>
        </div>
      )}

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
