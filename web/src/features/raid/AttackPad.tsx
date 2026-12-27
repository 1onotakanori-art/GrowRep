import { useState } from 'react';
import { collectSetValues, sumSetValues } from '../../lib/multi-set';
import { formatDailyCount } from '../../lib/daily-mission';
import { formatPoints } from '../../lib/free-raid';
import SetPad from '../daily/SetPad';
import styles from './FreeRaid.module.css';

/** 筋力を溜めて（回数を入れて）攻撃する（投稿する）ところ。 */
export default function AttackPad({
  pointsOf,
  busy,
  resting,
  onAttack,
}: {
  /** 合計の回数から、入るポイントを出す */
  pointsOf: (reps: number) => number;
  busy: boolean;
  /** チートデイの0ptの間か */
  resting: boolean;
  /** 投稿する回数（セット順）。true を返したら空に戻す */
  onAttack: (values: number[]) => Promise<boolean>;
}) {
  const [sets, setSets] = useState<number[]>([0]);
  const { values, error } = collectSetValues(sets.map(String));
  const reps = sumSetValues(values);
  const points = formatPoints(pointsOf(reps));

  async function attack() {
    if (busy || error) return;
    if (await onAttack(values)) setSets([0]);
  }

  return (
    <>
      <div className={styles.charge}>
        {resting ? (
          <span className={styles.restNote}>チートデイ中。いまは0ptです</span>
        ) : (
          <span>筋力を溜める</span>
        )}
        <span>
          {formatDailyCount(reps)}回 ＝<strong>{points}pt</strong>
        </span>
      </div>
      <SetPad unit="回" sets={sets} onChange={setSets} compact />
      <button
        type="button"
        className={styles.attack}
        disabled={busy || error != null}
        onClick={attack}
      >
        {busy ? (
          <i className="fa-solid fa-circle-notch spin" />
        ) : (
          <>
            <i className="fa-solid fa-hand-fist" /> {error ? '攻撃' : resting ? '0pt のまま記録する' : `${points}pt で攻撃！`}
          </>
        )}
      </button>
    </>
  );
}
