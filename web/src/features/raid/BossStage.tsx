import { useEffect, useState } from 'react';
import {
  FREE_RAID_LABEL,
  bossForm,
  bossMood,
  bossName,
  formatPoints,
  formatRate,
  freeRaidChainAt,
  freeRaidHpAt,
  freeRaidSurgeUntil,
  type FreeRaidRound,
  type FreeRaidState,
} from '../../lib/free-raid';
import { RAID_CHEAT_BONUS, cheatAt, itemClock } from '../../lib/raid-items';
import { formatDailyDateLabel } from '../../lib/daily-mission';
import BossArt, { hasDefeatedPicture, hasPose, isFloating, type BossPose } from './BossArt';
import ChainMeter, { formatSpan } from './ChainMeter';
import CoinDrop, { COIN_DROP_MS, freshCoins } from './CoinDrop';
import { isIntroPending } from './boss-intro';
import styles from './FreeRaid.module.css';

/** 投稿した直後の一撃。id が変わるたびに演出をやり直す。 */
export interface Hit {
  id: number;
  points: number;
  /** 連鎖攻撃になったか */
  chain?: boolean;
  /** どちらのボスへの攻撃か */
  round: FreeRaidRound;
}

const DAMAGE_MS = 900;
const RECOVERY_MS = 2600;
/** 反撃の演出の長さと、自分の一撃の演出が終わるまでの間 */
const COUNTER_MS = 2000;
const COUNTER_DELAY_MS = 1500;
/** 演出の順番: 一撃 → コイン → 反撃。コインは一撃の数字が消えるころに飛び出す */
const COIN_DELAY_MS = 1100;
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
  const { round } = state;
  const form = bossForm(hp, state.goal, round);
  const surgeUntil = freeRaidSurgeUntil(state, now);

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
    if (hit && hit.round === round) setPose('damage');
  }, [hit, round]);
  // 体力が戻るたび（開いた直後と1分ごと）に、プロテインを飲む絵を少しだけ見せる
  const healing = form !== 0 && hp < state.goal;
  useEffect(() => {
    if (!healing) return;
    const id = window.setTimeout(() => setPose('recovery'), 1500);
    return () => window.clearTimeout(id);
  }, [healing, now]);
  const { counter } = state;
  const counterAt = counter?.at ?? null;
  const coming = freshCoins(state).length > 0;
  const [striking, setStriking] = useState(false);
  useEffect(() => {
    if (counterAt === null || localStorage.getItem(COUNTER_SEEN_KEY) === String(counterAt)) return;
    // 同じ攻撃でコインももらったら、コインの演出が終わるのを待つ
    const wait = coming ? COIN_DELAY_MS + COIN_DROP_MS : COUNTER_DELAY_MS;
    const start = window.setTimeout(() => {
      localStorage.setItem(COUNTER_SEEN_KEY, String(counterAt));
      setStriking(true);
    }, wait);
    return () => window.clearTimeout(start);
    // coming は反撃が起きた時点のものだけを使う（コインを見せ終えて変わっても、待ち直さない）
  }, [counterAt]);
  useEffect(() => {
    if (!striking) return;
    const id = window.setTimeout(() => setStriking(false), COUNTER_MS);
    return () => window.clearTimeout(id);
  }, [striking]);
  const covered = isIntroPending(state);
  // 倒した一撃は前のボスに当たったもの。次の形態には出さない
  const shown = hit && hit.round === round ? hit : null;
  const width = `${(hp / state.goal) * 100}%`;
  const chain = freeRaidChainAt(state, now);
  const clock = itemClock(state.items, now);
  const cheat = state.cleared ? null : cheatAt(state.items, state.me.userId, clock);

  return (
    <div>
      <div className={styles.stageLabel}>
        <span>{FREE_RAID_LABEL}</span>
        <span>
          {formatDailyDateLabel(state.dateKey)}・{state.day}日目 / {state.dayCount}日
        </span>
      </div>
      <div className={styles.bossHead}>
        <span className={styles.bossName}>{bossName(round)}</span>
        {surgeUntil !== null ? (
          <span className={styles.surge}>
            <i className="fa-solid fa-heart-pulse" aria-hidden="true" /> 超回復中 残り
            {formatSpan(Math.max(1, Math.ceil((surgeUntil - now) / 60000)))}
          </span>
        ) : (
          <span className={styles.bossMood}>{bossMood(round, form)}</span>
        )}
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
          key={shown?.id ?? 'idle'}
          className={striking ? styles.bossStrike : shown ? styles.bossHit : undefined}
        >
          <BossArt
            round={round}
            form={form}
            pose={hasPose(round, form, pose) ? pose : 'stand'}
            className={`${styles.boss} ${
              form === 0
                ? hasDefeatedPicture(round)
                  ? ''
                  : styles.bossDown
                : isFloating(round)
                  ? styles.bossFloat
                  : styles.bossIdle
            }`}
          />
        </div>
        {cheat && (
          <span className={`${styles.cheat} ${cheat.phase === 'boost' ? styles.cheatOn : ''}`}>
            <strong>
              <i className="fa-solid fa-burger" aria-hidden="true" /> チートデイ{' '}
              {cheat.phase === 'rest' ? '0pt' : `${RAID_CHEAT_BONUS}倍`}
            </strong>
            残り{formatSpan(Math.max(1, Math.ceil((cheat.until - clock) / 60000)))}
          </span>
        )}
        {shown && (
          <span key={`d${shown.id}`} className={styles.damage}>
            {shown.chain && <small>連鎖攻撃</small>}-{formatPoints(shown.points)}
          </span>
        )}
        {striking && counter && (
          <span className={styles.counterText} role="status">
            {counter.blocked ? '差し入れで防いだ！' : 'ボスの反撃！'}
            <small>
              {counter.blocked
                ? 'ダメージは下がりません'
                : `今日は全員のダメージが${formatRate(counter.now)}倍${counter.halved ? '（差し入れで半分防いだ）' : ''}`}
            </small>
          </span>
        )}
        {/* 次の形態が出てくる演出が重なっている間は待つ */}
        {!covered && <CoinDrop state={state} delay={COIN_DELAY_MS} />}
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
