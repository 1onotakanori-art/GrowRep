import { useState } from 'react';
import { collectSetValues, sumSetValues } from '../../lib/multi-set';
import { formatDailyCount } from '../../lib/daily-mission';
import SetPad from './SetPad';
import styles from './MultiSetInput.module.css';

interface Props {
  unit: string;
  /** 投稿前の時点での合計（個人の今日の合計、またはレイドのみんなの合計） */
  baseTotal: number;
  /** 見通しのバーの基準。null ならバーを出さない */
  goal: number | null;
  /** バー横の表記（「目標」「ボスの体力」など） */
  goalLabel: string;
  busy: boolean;
  note: string;
  /** 投稿する回数（セット順）。true を返したら入力を空に戻す */
  onSubmit: (values: number[]) => Promise<boolean>;
}

/** デイリーの記録入力。回数はボタンで入れ、投稿はセットごとに1件ずつ。 */
export default function MultiSetInput({
  unit,
  baseTotal,
  goal,
  goalLabel,
  busy,
  note,
  onSubmit,
}: Props) {
  const [sets, setSets] = useState<number[]>([0]);
  const { values, error } = collectSetValues(sets.map(String));
  const sum = sumSetValues(values);
  const after = baseTotal + sum;

  async function submit() {
    if (busy || error) return;
    if (await onSubmit(values)) setSets([0]);
  }

  const pct = (n: number) => (goal && goal > 0 ? Math.min(100, (n / goal) * 100) : 0);
  const doneW = pct(baseTotal);
  const pendW = Math.max(0, pct(after) - doneW);
  const alreadyCleared = goal != null && baseTotal >= goal;
  const willClear = goal != null && !alreadyCleared && after >= goal && sum > 0;

  return (
    <div className={styles.card}>
      <h3 className={styles.title}>
        <i className="fa-solid fa-pen-to-square" /> 記録を投稿
      </h3>

      <div className={styles.block}>
        <div className={styles.label}>
          <span>やったセット</span>
          <span>
            合計 {formatDailyCount(sum)}
            {unit}
          </span>
        </div>
        <SetPad unit={unit} sets={sets} onChange={setSets} />
      </div>

      {goal != null && (
        <div className={styles.forecast}>
          <div className={`${styles.bar} ${after >= goal ? styles.barFull : ''}`}>
            <div className={styles.barDone} style={{ width: `${doneW}%` }} />
            <div
              className={styles.barPend}
              style={{ left: `${doneW}%`, width: `${pendW}%` }}
            />
          </div>
          <div className={styles.forecastText}>
            <span>
              投稿後 {formatDailyCount(after)} / {formatDailyCount(goal)}
              {unit}
            </span>
            {willClear ? (
              <span className={styles.ok}>
                <i className="fa-solid fa-circle-check" /> 投稿で達成！
              </span>
            ) : alreadyCleared ? (
              <span className={styles.ok}>達成済み</span>
            ) : (
              <span>
                {goalLabel}まであと {formatDailyCount(goal - after)}
                {unit}
              </span>
            )}
          </div>
        </div>
      )}

      <button
        className="btn-primary"
        disabled={busy || error != null}
        onClick={submit}
      >
        {busy ? (
          <i className="fa-solid fa-circle-notch spin" />
        ) : error ? (
          '投稿'
        ) : values.length > 1 ? (
          `${values.length}セット・${formatDailyCount(sum)}${unit}を投稿`
        ) : (
          `${formatDailyCount(sum)}${unit}を投稿`
        )}
      </button>
      <p className={styles.note}>{note}</p>
    </div>
  );
}
