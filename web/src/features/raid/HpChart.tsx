import { useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import {
  formatPoints,
  freeRaidDateKeys,
  laterBossOf,
  raidResultLabel,
  type FreeRaidHpPoint,
  type FreeRaidState,
} from '../../lib/free-raid';
import { formatDailyDateLabel, getDailyBoundariesJST } from '../../lib/daily-mission';
import score from '../../views/RaidScoreView.module.css';
import styles from './RaidStatus.module.css';

// 図の大きさ（viewBox）。幅はカードに合わせて伸び縮みする
const W = 340;
const H = 178;
const LEFT = 41;
const RIGHT = 336;
const TOP = 12;
const BOTTOM = 154;

/** ボスの体力の推移。横軸は初日から最終日まで。日を押すと、その日の増減が出る。 */
export default function HpChart({ state }: { state: FreeRaidState }) {
  const { resolved } = useTheme();
  const keys = freeRaidDateKeys();
  const [picked, setPicked] = useState<string | null>(null);
  const day =
    state.hpDays.find((d) => d.dateKey === picked) ||
    state.hpDays[state.hpDays.length - 1];

  const from = getDailyBoundariesJST(keys[0]).start.getTime();
  const to = getDailyBoundariesJST(keys[keys.length - 1]).end.getTime();
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (RIGHT - LEFT);
  // 縦軸は、最初のボスの最大体力のまま（後の形態のほうが小さい）
  const top = Math.max(state.goal, state.kills[0]?.goal ?? 0);
  const y = (hp: number) => BOTTOM - (hp / top) * (BOTTOM - TOP);
  const xy = (p: FreeRaidHpPoint) => `${x(p.at).toFixed(2)} ${y(p.hp).toFixed(2)}`;

  const log = state.hpLog;
  const last = log[log.length - 1];
  // 出てきた形態の札。線の右上に置き、右端に近ければ左へ逃がす。
  // 1日おきに並ぶこともあるので、重ならないように「第三」「最終」と短く出す
  const births = log.flatMap((p) => {
    const boss = p.born && laterBossOf(p.born);
    return boss ? [{ p, label: boss.label.slice(0, 2), left: x(p.at) > RIGHT - 30 }] : [];
  });
  const segments = log.slice(1).flatMap((p, i) => (p.born ? [] : [{
    d: `M${xy(log[i])}L${xy(p)}`,
    attack: p.at === log[i].at,
  }]));
  const lineOf = (attack: boolean) =>
    segments
      .filter((s) => s.attack === attack)
      .map((s) => s.d)
      .join('');
  const colW = (RIGHT - LEFT) / keys.length;
  const dayIndex = keys.indexOf(day.dateKey);
  // 札は、線が通らない右下に置く。右端に近ければ左下、底に近ければ点の上へ逃がす
  const nowLabel = state.cleared ? '討伐' : '今';
  const onLeft = x(last.at) > RIGHT - 10 - nowLabel.length * 11;
  const onTop = y(last.hp) > BOTTOM - 16;

  return (
    <div
      className={`${score.card} ${styles.hp} ${resolved === 'dark' ? styles.hpDark : ''}`}
    >
      <div className={score.cardHead}>
        <span>
          <i className="fa-solid fa-heart-pulse" /> ボスの体力
        </span>
        <span className={score.count}>
          {raidResultLabel(state)}
        </span>
      </div>

      <div className={styles.legend}>
        <span>
          <i className={styles.keyAttack} /> 攻撃で減った
        </span>
        <span>
          <i className={styles.keyHeal} /> 超回復で戻った
        </span>
      </div>

      <div className={styles.chart}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <rect
            x={LEFT + colW * dayIndex}
            y={TOP}
            width={colW}
            height={BOTTOM - TOP}
            className={styles.pick}
          />
          {[1, 0.5, 0].map((r) => (
            <g key={r}>
              <line
                x1={LEFT}
                x2={RIGHT}
                y1={y(top * r)}
                y2={y(top * r)}
                className={styles.grid}
              />
              <text x={LEFT - 5} y={y(top * r) + 3} textAnchor="end">
                {formatPoints(top * r)}
              </text>
            </g>
          ))}
          <path
            d={`M${x(log[0].at)} ${BOTTOM}${log.map((p) => `L${xy(p)}`).join('')}L${x(last.at)} ${BOTTOM}Z`}
            className={styles.area}
          />
          {births.map(({ p, label, left }) => (
            <g key={p.born}>
              <path d={`M${x(p.at)} ${y(0)}L${xy(p)}`} className={styles.born} />
              <text
                x={x(p.at) + (left ? -5 : 5)}
                y={y(p.hp) - 5}
                textAnchor={left ? 'end' : 'start'}
                className={styles.nowText}
              >
                {label}
              </text>
            </g>
          ))}
          <path d={lineOf(false)} className={styles.heal} />
          <path d={lineOf(true)} className={styles.attack} />
          {!state.waiting && (
            <>
              <circle cx={x(last.at)} cy={y(last.hp)} r={4} className={styles.now} />
              <text
                x={x(last.at) + (onLeft ? -8 : 8)}
                y={y(last.hp) + (onTop ? -6 : 13)}
                textAnchor={onLeft ? 'end' : 'start'}
                className={styles.nowText}
              >
                {nowLabel}
              </text>
            </>
          )}
        </svg>
        {/* 日ごとの当たり判定と日付。図の上に重ねる */}
        <div
          className={styles.days}
          style={{
            left: `${(LEFT / W) * 100}%`,
            right: `${((W - RIGHT) / W) * 100}%`,
            gridTemplateColumns: `repeat(${keys.length}, 1fr)`,
          }}
        >
          {keys.map((k, i) => {
            const [, m, d] = k.split('-').map(Number);
            const on = k === day.dateKey;
            return (
              <button
                key={k}
                type="button"
                disabled={i >= state.hpDays.length}
                aria-pressed={on}
                aria-label={`${formatDailyDateLabel(k)}の増減`}
                className={on ? styles.dayOn : undefined}
                onClick={() => setPicked(k)}
              >
                {i === 0 || d === 1 ? `${m}/${d}` : d}
              </button>
            );
          })}
        </div>
      </div>

      <dl className={styles.dayDetail} aria-live="polite">
        <div>
          <dt>{formatDailyDateLabel(day.dateKey)}</dt>
          <dd>{day.dateKey === state.dateKey ? '今日' : `${dayIndex + 1}日目`}</dd>
        </div>
        <div>
          <dt>攻撃</dt>
          <dd className={styles.minus}>-{formatPoints(day.damage)}</dd>
        </div>
        <div>
          <dt>超回復</dt>
          <dd className={styles.plus}>+{formatPoints(day.healed)}</dd>
        </div>
        <div>
          <dt>{day.dateKey === state.dateKey ? '今の残り' : '終わりの残り'}</dt>
          <dd>{formatPoints(Math.ceil(day.hp))}</dd>
        </div>
      </dl>
    </div>
  );
}
