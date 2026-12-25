import { useState, type CSSProperties } from 'react';
import { MULTI_SET_MAX, MULTI_SET_STEPS, stepSetValue } from '../../lib/multi-set';
import { formatDailyCount } from '../../lib/daily-mission';
import styles from './SetPad.module.css';

/** 窓は1段に5つまで。下の回数ボタンの5列とそろう */
const COLUMNS = 5;

/**
 * セットごとの回数を、ボタンだけで入れる部品。
 * 窓（セット）を選び、-1 / +1 / +5 / +10 / クリア で回数を変える。
 * 数字の入力欄は使わないので、キーボードは出ない。
 */
export default function SetPad({
  unit,
  sets,
  onChange,
  compact = false,
}: {
  unit: string;
  /** セット順の回数（最低1つ） */
  sets: number[];
  onChange: (sets: number[]) => void;
  /** 1画面に収めたい所で使う。窓を低くし、2段になったらさらに詰める */
  compact?: boolean;
}) {
  const [active, setActive] = useState(0);
  // 投稿後などに外からセットが減ることがある
  const cur = Math.min(active, sets.length - 1);

  const setValue = (v: number) => onChange(sets.map((s, i) => (i === cur ? v : s)));

  function add() {
    // 直前のセットと同じ回数で増やす（同じ回数で続けることが多いため）
    onChange([...sets, sets[sets.length - 1]]);
    setActive(sets.length);
  }

  function remove(i: number) {
    onChange(sets.length > 1 ? sets.filter((_, j) => j !== i) : [0]);
    if (i < cur) setActive(cur - 1);
  }

  const canAdd = sets.length < MULTI_SET_MAX;
  const cells = sets.length + (canAdd ? 1 : 0);
  const twoRows = cells > COLUMNS;

  return (
    <div className={styles.pad}>
      <div
        className={`${styles.grid} ${compact ? styles.compact : ''}`}
        data-set-rows={twoRows ? 2 : 1}
        style={{ '--set-columns': Math.min(cells, COLUMNS) } as CSSProperties}
      >
        {sets.map((v, i) => (
          <div key={i} className={`${styles.chip} ${i === cur ? styles.chipOn : ''}`}>
            <button
              type="button"
              className={styles.chipBody}
              aria-pressed={i === cur}
              aria-label={`${i + 1}セット目 ${v}${unit}`}
              onClick={() => setActive(i)}
            >
              <span className={styles.chipIdx}>{i + 1}セット</span>
              <span className={v > 0 ? styles.chipValue : styles.chipEmpty}>
                {formatDailyCount(v)}
              </span>
            </button>
            {sets.length > 1 && (
              <button
                type="button"
                className={styles.remove}
                aria-label={`${i + 1}セット目を削除`}
                onClick={() => remove(i)}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            )}
          </div>
        ))}
        {canAdd && (
          <button
            type="button"
            className={`${styles.chip} ${styles.add}`}
            aria-label="セットを追加"
            onClick={add}
          >
            <i className="fa-solid fa-plus" />
          </button>
        )}
      </div>

      <div className={styles.keys} role="group" aria-label={`${cur + 1}セット目の${unit}数`}>
        {MULTI_SET_STEPS.map((step) => (
          <button
            key={step}
            type="button"
            className={styles.key}
            disabled={step < 0 && sets[cur] === 0}
            onClick={() => setValue(stepSetValue(sets[cur], step))}
          >
            {step > 0 ? `+${step}` : step}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.key} ${styles.clear}`}
          disabled={sets[cur] === 0}
          onClick={() => setValue(0)}
        >
          クリア
        </button>
      </div>
    </div>
  );
}
