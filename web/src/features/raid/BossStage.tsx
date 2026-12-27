import { useEffect, useRef, useState } from 'react';
import {
  BOSS_FORM_LABEL,
  FREE_RAID_BOSS_NAME,
  FREE_RAID_LABEL,
  bossForm,
  formatPoints,
  freeRaidChainAt,
  freeRaidHpAt,
  type FreeRaidSlotId,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyDateLabel } from '../../lib/daily-mission';
import BossArt, {
  hasDefeatedPicture,
  hasPose,
  pickTraining,
  preloadTraining,
  type BossPose,
} from './BossArt';
import ChainMeter from './ChainMeter';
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
/** 反撃の演出の長さと、自分の一撃の演出が終わるまでの間 */
const COUNTER_MS = 2000;
const COUNTER_DELAY_MS = 1500;
/** 反撃中に、ボスが種目をやっている絵を挟む間隔と長さ */
const TRAINING_EVERY_MS = 12000;
const TRAINING_MS = 4000;
/** 反撃の演出を最後に見た反撃の時刻。だれの攻撃で起きても、1台で1回だけ見せる */
const COUNTER_SEEN_KEY = 'growrep_raid_counter_seen';

/** ボスの舞台: 名前、体力、絵。連鎖の判定と残り時間は絵の左下、発動中の印は右下に重ねる（縦の場所を取らない）。 */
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
  const { counter } = state;
  const counterAt = counter?.at ?? null;
  const [striking, setStriking] = useState(false);
  useEffect(() => {
    if (counterAt === null || localStorage.getItem(COUNTER_SEEN_KEY) === String(counterAt)) return;
    const start = window.setTimeout(() => {
      localStorage.setItem(COUNTER_SEEN_KEY, String(counterAt));
      setStriking(true);
    }, COUNTER_DELAY_MS);
    return () => window.clearTimeout(start);
  }, [counterAt]);
  useEffect(() => {
    if (!striking) return;
    const id = window.setTimeout(() => setStriking(false), COUNTER_MS);
    return () => window.clearTimeout(id);
  }, [striking]);
  // 反撃した瞬間と、反撃を受けている間はときどき、ボスが種目をやっている絵を見せる
  const [training, setTraining] = useState<FreeRaidSlotId | null>(null);
  const lastTraining = useRef<FreeRaidSlotId | null>(null);
  const countered = !!counter && !counter.blocked;
  useEffect(() => {
    if (!countered) return;
    preloadTraining();
    const show = () => setTraining((lastTraining.current = pickTraining(lastTraining.current)));
    if (striking) show();
    const id = window.setInterval(show, TRAINING_EVERY_MS);
    return () => window.clearInterval(id);
  }, [countered, striking]);
  useEffect(() => {
    if (!training) return;
    const id = window.setTimeout(() => setTraining(null), TRAINING_MS);
    return () => window.clearTimeout(id);
  }, [training]);
  const width = `${(hp / state.goal) * 100}%`;
  const chain = freeRaidChainAt(state, now);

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
          {state.finisher && `とどめ: ${state.finisher}`}
          {counter && !counter.blocked && (
            <span className={styles.counterMark}>
              <i className="fa-solid fa-burst" /> 反撃を受けている
            </span>
          )}
        </span>
        <span>
          {formatPoints(Math.ceil(hp))} / {formatPoints(state.goal)}pt
        </span>
      </div>

      <div className={styles.bossWrap}>
        <div
          key={hit?.id ?? 'idle'}
          className={striking ? styles.bossStrike : hit ? styles.bossHit : undefined}
        >
          <BossArt
            form={form}
            pose={hasPose(form, pose) ? pose : 'stand'}
            training={countered && pose !== 'damage' ? training : null}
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
        {striking && counter && (
          <span className={styles.counterText} role="status">
            {counter.blocked ? '差し入れで防いだ！' : 'ボスの反撃！'}
            <small>
              {counter.blocked
                ? 'ダメージは下がりません'
                : '今日は全員のダメージが下がる'}
            </small>
          </span>
        )}
        {chain && <ChainMeter chain={chain} now={now} minutes={state.chainMinutes} />}
        {chain?.on && (
          <span className={styles.chainBadge}>
            <i className="fa-solid fa-bolt" /> 連鎖攻撃
          </span>
        )}
      </div>
    </div>
  );
}
