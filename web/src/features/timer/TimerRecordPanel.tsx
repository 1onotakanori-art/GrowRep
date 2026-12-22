import { memo, useRef, type CSSProperties } from 'react';
import {
  NOTE_MAX,
  isEmptyRecord,
  parseReps,
  setReps,
  totalReps,
  type TimerRecord,
} from '../../lib/timer-records';
import styles from './TimerRecordPanel.module.css';

/** 1段に並べる窓の数 */
const COLUMNS = 5;

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface PanelProps {
  record: TimerRecord;
  /** いまのセット（1起点）。レスト中は終わったばかりのセット。止まっている間は null */
  activeSet: number | null;
  /** 終わった記録や過去の記録を開いているとき true（いつの記録かと「閉じる」を出す） */
  past: boolean;
  onChange: (id: number, update: (r: TimerRecord) => TimerRecord) => void;
  onClose: () => void;
  onTypingChange: (typing: boolean) => void;
}

/**
 * 記録メモの入力欄。セット数ぶんの窓を並べ、それぞれに回数を直接打ち込む。
 *
 * どの窓を打っているかは本人だけが変える。セットが進んでも枠の色で知らせるだけで、
 * フォーカスは動かさない（打っている途中の数字が別のセットに入らないように）。
 *
 * タイマーは毎フレーム再描画されるので、memo で入力欄を巻き込まないようにしている。
 */
export const TimerRecordPanel = memo(function TimerRecordPanel({
  record,
  activeSet,
  past,
  onChange,
  onClose,
  onTypingChange,
}: PanelProps) {
  const ref = useRef<HTMLElement>(null);
  const cols = Math.min(COLUMNS, record.reps.length);

  return (
    <section
      ref={ref}
      className={styles.panel}
      aria-label="記録メモ"
      onFocus={(e) => {
        if (e.target instanceof HTMLInputElement) onTypingChange(true);
      }}
      onBlur={() => {
        // 窓から窓へ移っただけなら入力中のまま。少し待つのは、ストップなどを押した瞬間に
        // 配置が戻ってボタンを押し損ねないようにするため
        window.setTimeout(() => {
          const el = document.activeElement;
          if (!(el instanceof HTMLInputElement && ref.current?.contains(el))) {
            onTypingChange(false);
          }
        }, 200);
      }}
    >
      {past && (
        <div className={styles.head}>
          <span>{formatDate(record.id)} の記録メモ</span>
          <button type="button" className={styles.close} onClick={onClose}>
            閉じる
          </button>
        </div>
      )}

      <div className={styles.sets} style={{ '--cols': cols } as CSSProperties}>
        {record.reps.map((v, i) => (
          <label
            key={i}
            className={`${styles.set} ${i + 1 === activeSet ? styles.setNow : ''}`}
          >
            <span className={styles.setIdx}>{i + 1}</span>
            <input
              className={styles.reps}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="–"
              aria-label={`セット${i + 1}の回数`}
              value={v ?? ''}
              onChange={(e) => {
                const next = parseReps(e.target.value);
                onChange(record.id, (r) => setReps(r, i, next));
              }}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
          </label>
        ))}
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
          onChange(record.id, (r) => ({ ...r, note }));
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
