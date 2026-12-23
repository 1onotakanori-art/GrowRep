import { formatSetTime, type ScoredSet } from '../../lib/continuous-set';
import type { FreeExerciseMap } from '../../lib/types';
import styles from './SetBreakdown.module.css';

/**
 * ランキングの内訳のうち、連続種目のセット部分。
 * 採用された1周は種目ごとの記録と%、ほかの周は合計点と記録だけを新しい順に並べる。
 */
export default function SetBreakdown({
  title,
  short,
  keys,
  sets,
  scores,
  freeExercises,
}: {
  title: string;
  short: Record<string, string>;
  keys: string[];
  sets: ScoredSet[];
  scores: Record<string, number>;
  freeExercises: FreeExerciseMap;
}) {
  const adopted = sets.find((s) => s.adopted);
  const others = sets.filter((s) => !s.adopted).sort((a, b) => b.at - a.at);
  const filled = (s: ScoredSet) => keys.filter((k) => s.values[k] > 0).length;
  const unit = (k: string) => (freeExercises[k]?.barbarian ? '秒' : '');

  return (
    <div className={styles.wrap}>
      <div className={styles.title}>{title}</div>
      {!adopted && <p className={styles.none}>まだ記録がありません</p>}
      {adopted && (
        <div className={styles.adopted}>
          <div className={styles.head}>
            <span className={styles.time}>
              {formatSetTime(adopted.at)} の1周
            </span>
            <span className={styles.badge}>採用</span>
            {filled(adopted) < keys.length && (
              <span className={styles.partial}>
                {filled(adopted)}/{keys.length}種目
              </span>
            )}
            <span className={styles.score}>{adopted.score.toFixed(1)}</span>
          </div>
          <div className={styles.grid}>
            {keys.map((k) => (
              <div key={k} className={styles.cell}>
                <span className={styles.label}>{short[k]}</span>
                <span className={styles.val}>
                  {adopted.values[k] ? `${adopted.values[k]}${unit(k)}` : '–'}
                </span>
                <span className={styles.pct}>
                  {(scores[k] || 0).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {others.map((s, i) => (
        <div key={`${s.at}-${i}`} className={styles.other}>
          <span className={styles.time}>{formatSetTime(s.at)}</span>
          <span className={styles.vals}>
            {keys
              .map((k) => (s.values[k] ? `${s.values[k]}${unit(k)}` : '–'))
              .join(' / ')}
          </span>
          <span className={styles.otherScore}>{s.score.toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}
