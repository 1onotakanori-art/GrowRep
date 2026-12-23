import { useRef, useState } from 'react';
import { ExerciseIcon } from '../../components/ui';
import { continuousLabels } from '../../lib/continuous-set';
import type { FreeExerciseMap } from '../../lib/types';
import styles from './ContinuousSetForm.module.css';

const VALUE_MAX = 10000;

export interface SetEntry {
  key: string;
  value: number;
}

/**
 * 連続種目の入力欄。通しでやった1周分をまとめて1回で投稿する。
 * できなかった種目は空のままでよい（その種目は0点になる）。
 */
export default function ContinuousSetForm({
  keys,
  freeExercises,
  busy,
  onSubmit,
}: {
  keys: string[];
  freeExercises: FreeExerciseMap;
  busy: boolean;
  /** true を返したら入力を空に戻す */
  onSubmit: (entries: SetEntry[]) => Promise<boolean>;
}) {
  const [raw, setRaw] = useState<Record<string, string>>({});
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const { title, short } = continuousLabels(keys, freeExercises);

  // 全角数字も受け付ける。数字以外は入れさせない
  function edit(key: string, v: string) {
    const digits = v.normalize('NFKC').replace(/\D/g, '').slice(0, 5);
    setRaw((prev) => ({ ...prev, [key]: digits }));
  }

  const entries = keys
    .map((key) => ({ key, value: parseInt(raw[key] || '', 10) || 0 }))
    .filter((e) => e.value > 0);
  const tooBig = entries.some((e) => e.value > VALUE_MAX);
  const ready = entries.length > 0 && !tooBig;

  async function submit() {
    if (busy || !ready) return;
    if (await onSubmit(entries)) setRaw({});
  }

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <span className={styles.icon}>
          <ExerciseIcon icon={freeExercises[keys[0]]?.icon} />
        </span>
        <span className={styles.name}>{title}</span>
        <span className={styles.badge}>{keys.length}種目で1セット</span>
      </div>
      <p className={styles.note}>
        通しでやった1周分をまとめて入力してください。週でいちばん点の高い1周が採用されます。
      </p>
      <div className={styles.grid}>
        {keys.map((key, i) => (
          <label key={key} className={styles.cell}>
            <span className={styles.label}>{short[key]}</span>
            <span className={styles.inputRow}>
              <input
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                className={styles.input}
                type="text"
                inputMode="numeric"
                enterKeyHint={i < keys.length - 1 ? 'next' : 'done'}
                placeholder="–"
                value={raw[key] || ''}
                onChange={(e) => edit(key, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  const next = inputs.current[i + 1];
                  if (next) next.focus();
                  else e.currentTarget.blur();
                }}
              />
              <span className={styles.unit}>
                {freeExercises[key]?.barbarian ? '秒' : '回'}
              </span>
            </span>
          </label>
        ))}
      </div>
      {tooBig && (
        <p className={styles.error}>1〜{VALUE_MAX}の整数で入力してください</p>
      )}
      {ready && entries.length < keys.length && (
        <p className={styles.partial}>空の種目は0点で数えます。</p>
      )}
      <button
        className="btn-primary"
        disabled={busy || !ready}
        onClick={submit}
      >
        {busy ? (
          <i className="fa-solid fa-circle-notch spin" />
        ) : ready && entries.length < keys.length ? (
          `${entries.length}/${keys.length}種目で投稿`
        ) : (
          '1セットとして投稿'
        )}
      </button>
      <details className={styles.rules}>
        <summary>ルールを見る</summary>
        {keys.map((key) => (
          <div key={key} className={styles.rule}>
            <strong>{short[key]}</strong>
            <p>{freeExercises[key]?.rule}</p>
          </div>
        ))}
      </details>
    </div>
  );
}
