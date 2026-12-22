import { memo, useEffect, useState } from 'react';
import {
  NOTE_MAX,
  addReps,
  isEmptyRecord,
  parseReps,
  previousReps,
  setReps,
  totalReps,
  type TimerRecord,
} from '../../lib/timer-records';
import styles from './TimerRecordPanel.module.css';

interface PanelProps {
  record: TimerRecord;
  /** いま終わったばかりのセット（1起点）。レスト中と完了時だけ入る */
  justEndedSet: number | null;
  onChange: (id: number, update: (r: TimerRecord) => TimerRecord) => void;
}

/**
 * 記録メモの入力。タイマーと同じ画面に置き、ボタンだけでも回数を入れられる。
 *
 * セットが終わった瞬間に、そのセットへ自動で切り替わる。次のセットが始まっても
 * 切り替えない（レストが短く、始まってから書き終えることがあるため）。
 *
 * タイマーは毎フレーム再描画されるので、memo で入力欄を巻き込まないようにしている。
 */
export const TimerRecordPanel = memo(function TimerRecordPanel({
  record,
  justEndedSet,
  onChange,
}: PanelProps) {
  const [selected, setSelected] = useState(() =>
    Math.max(0, record.reps.indexOf(null)),
  );
  useEffect(() => {
    if (justEndedSet !== null) setSelected(justEndedSet - 1);
  }, [justEndedSet]);

  const value = record.reps[selected];
  const prev = previousReps(record, selected);
  const update = (fn: (r: TimerRecord) => TimerRecord) => onChange(record.id, fn);
  const step = (delta: number) => (
    <button
      type="button"
      className={styles.step}
      aria-label={delta > 0 ? `${delta}回増やす` : `${-delta}回減らす`}
      disabled={delta < 0 && !value}
      onClick={() => update((r) => addReps(r, selected, delta))}
    >
      {delta > 0 ? `+${delta}` : `−${-delta}`}
    </button>
  );

  return (
    <section className={styles.panel} aria-label="記録メモ">
      <div className={styles.sets} role="group" aria-label="記録するセット">
        {record.reps.map((v, i) => (
          <button
            key={i}
            type="button"
            className={`${styles.set} ${i === selected ? styles.setOn : ''}`}
            aria-pressed={i === selected}
            aria-label={`セット${i + 1} ${v === null ? '未記入' : `${v}回`}`}
            onClick={() => setSelected(i)}
          >
            <span className={styles.setIdx}>{i + 1}</span>
            <span className={styles.setVal}>{v ?? '–'}</span>
          </button>
        ))}
      </div>

      <div className={styles.head}>
        <span>セット{selected + 1}の回数</span>
        <button
          type="button"
          className={styles.same}
          disabled={prev === null || prev === value}
          onClick={() => update((r) => setReps(r, selected, prev))}
        >
          前と同じ{prev !== null && ` ${prev}回`}
        </button>
      </div>

      <div className={styles.entry}>
        {step(-1)}
        {/* key: セットが切り替わったら入力欄ごと替え、打ちかけの数字が次のセットに入らないようにする */}
        <input
          key={selected}
          className={styles.reps}
          type="text"
          inputMode="numeric"
          placeholder="–"
          aria-label={`セット${selected + 1}の回数`}
          value={value ?? ''}
          onChange={(e) => {
            const next = parseReps(e.target.value);
            update((r) => setReps(r, selected, next));
          }}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        {step(1)}
        {step(5)}
        {step(10)}
      </div>

      <input
        className={styles.note}
        type="text"
        maxLength={NOTE_MAX}
        placeholder="メモ（種目・重さなど）"
        aria-label="メモ"
        value={record.note}
        onChange={(e) => {
          const note = e.target.value;
          update((r) => ({ ...r, note }));
        }}
        onKeyDown={(e) => {
          // 日本語の変換を確定する Enter では閉じない
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
      />
    </section>
  );
});

interface HistoryProps {
  records: TimerRecord[];
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** これまでの記録メモ。タイマーが止まっている間だけ出す */
export function TimerRecordHistory({ records, onEdit, onDelete }: HistoryProps) {
  const written = records.filter((r) => !isEmptyRecord(r));
  if (written.length === 0) return null;
  return (
    <details className={styles.history}>
      <summary>これまでの記録メモ（{written.length}件）</summary>
      <ul>
        {written.map((r) => (
          <li key={r.id}>
            <div className={styles.historyBody}>
              <span className={styles.historyMeta}>
                {formatDate(r.id)} ・ {r.config.workSeconds}秒 / {r.config.restSeconds}秒 ×{' '}
                {r.config.sets}
              </span>
              <span className={styles.historyReps}>
                {r.reps.map((v) => v ?? '–').join(' / ')}（計{totalReps(r)}回）
              </span>
              {r.note.trim() !== '' && (
                <span className={styles.historyNote}>{r.note}</span>
              )}
            </div>
            <button type="button" onClick={() => onEdit(r.id)}>
              編集
            </button>
            <button
              type="button"
              className={styles.delete}
              onClick={() => {
                if (window.confirm('この記録メモを削除しますか？')) onDelete(r.id);
              }}
            >
              削除
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
