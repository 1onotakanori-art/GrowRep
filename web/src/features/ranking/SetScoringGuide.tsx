import type { FreeExerciseMap } from '../../lib/types';
import type { UserRecords } from '../../lib/scoring';
import styles from './SetScoringGuide.module.css';

/**
 * 連続種目の週の「得点の計算方法」。ランキングの順位表の上に、閉じた状態で置く。
 * 基準の数字は表示中の records から出すので、シミュレーターの書き換えにも合う。
 */
export default function SetScoringGuide({
  title,
  short,
  keys,
  exerciseCount,
  records,
  freeExercises,
}: {
  title: string;
  short: Record<string, string>;
  /** セットで採点する連続種目 */
  keys: string[];
  /** 週の種目の総数（通常の種目も含む） */
  exerciseCount: number;
  records: UserRecords;
  freeExercises: FreeExerciseMap;
}) {
  const mixed = exerciseCount > keys.length;
  const dropped = exerciseCount - 3; // 4種目以上の週は%の低い3種目を合計する
  const timed = keys.some((k) => freeExercises[k]?.barbarian);
  // 採用されたセットだけが records に入っているので、その中の最高がそのまま基準になる
  const baseOf = (k: string): string => {
    const vals = Object.values(records)
      .map((r) => r.exercises[k] || 0)
      .filter((v) => v > 0);
    if (vals.length === 0) return '–';
    return freeExercises[k]?.barbarian
      ? `${Math.min(...vals)}秒`
      : `${Math.max(...vals)}回`;
  };

  return (
    <details className={styles.guide}>
      <summary>
        <i className="fa-solid fa-circle-info" /> 得点の計算方法
      </summary>
      <ol className={styles.steps}>
        <li>
          「{title}」の{keys.length}種目を通しでやった1周を、1セットとして数えます。やらなかった種目は0%です。
        </li>
        <li>
          種目ごとに、自分の記録が基準の何%かを出します。基準は、全員の採用されたセットの中でいちばん良い記録です。
          {timed && '秒数で競う種目は、短いほど高くなります。'}
        </li>
        <li>
          {mixed && 'ほかの種目は、週のいちばん良い記録で%を出します。'}
          {dropped > 0
            ? `%がいちばん高い${dropped}種目を除き、残り3種目の%を合計します。`
            : '全種目の%を合計します。'}
        </li>
        <li>
          週でいちばん合計の高いセットが採用されます。採用されなかったセットの記録は、だれの得点にも影響しません。
        </li>
      </ol>
      <div className={styles.baseTitle}>いまの100%の基準</div>
      <div className={styles.bases}>
        {keys.map((k) => (
          <div key={k} className={styles.base}>
            <span>{short[k]}</span>
            <strong>{baseOf(k)}</strong>
          </div>
        ))}
      </div>
    </details>
  );
}
