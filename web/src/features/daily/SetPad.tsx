import { useEffect, useRef, useState } from 'react';
import { MULTI_SET_MAX, MULTI_SET_STEPS, stepSetValue } from '../../lib/multi-set';
import { formatDailyCount } from '../../lib/daily-mission';
import styles from './SetPad.module.css';

/**
 * セットごとの回数を、ボタンだけで入れる部品。
 * 窓（セット）を選び、-1 / +1 / +5 / +10 / クリア で回数を変える。
 * 数字の入力欄は使わないので、キーボードは出ない。
 */
export default function SetPad({
  unit,
  sets,
  onChange,
  oneRow = false,
}: {
  unit: string;
  /** セット順の回数（最低1つ） */
  sets: number[];
  onChange: (sets: number[]) => void;
  /** 窓を折り返さず横に流す。セットを増やしても高さが変わらない */
  oneRow?: boolean;
}) {
  const [active, setActive] = useState(0);
  // 投稿後などに外からセットが減ることがある
  const cur = Math.min(active, sets.length - 1);

  // 横に流しているときは、選んでいる窓を見える位置に寄せる
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const chip = el?.children[cur] as HTMLElement | undefined;
    if (!oneRow || !el || !chip) return;
    el.scrollLeft = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
  }, [oneRow, cur, sets.length]);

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

  const addButton = sets.length < MULTI_SET_MAX && (
    <button
      type="button"
      className={`${styles.chip} ${styles.add}`}
      aria-label="セットを追加"
      onClick={add}
    >
      <i className="fa-solid fa-plus" />
    </button>
  );

  return (
    <div className={styles.pad}>
      <div className={oneRow ? styles.rowWrap : undefined}>
        <div ref={row} className={oneRow ? styles.row : styles.grid}>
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
          {!oneRow && addButton}
        </div>
        {oneRow && addButton}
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
