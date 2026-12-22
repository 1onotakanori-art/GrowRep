import { useCallback, useEffect, useState } from 'react';
import {
  createRecord,
  parseRecords,
  resizeRecord,
  serializeRecords,
  startRecord,
  timerRecordsKey,
  type TimerRecord,
} from '../../lib/timer-records';
import type { WorkRestConfig } from '../../lib/work-rest';

function load(key: string): TimerRecord[] {
  try {
    return parseRecords(localStorage.getItem(key));
  } catch {
    return [];
  }
}

/** 記録メモの一覧と、いま入力欄に出している1件。変更のたびに端末へ保存する */
export function useTimerRecords(userId: string) {
  const key = timerRecordsKey(userId);
  const [records, setRecords] = useState(() => load(key));
  const [currentId, setCurrentId] = useState<number | null>(null);
  /** まだスタートしていない、書き始めの記録 */
  const [draftId, setDraftId] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(key, serializeRecords(records));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [key, records]);

  const isDraft = currentId !== null && currentId === draftId;

  /** スタート前に書き始めたとき。スタートするとそのまま今回の記録になる */
  const create = useCallback(
    (config: WorkRestConfig, fn: (r: TimerRecord) => TimerRecord) => {
      const id = Date.now();
      setRecords((cur) => startRecord(cur, fn(createRecord(id, config))));
      setCurrentId(id);
      setDraftId(id);
    },
    [],
  );

  /** スタートを押したとき。書き始めた記録があれば引き継ぎ、無ければ新しく作る */
  const begin = useCallback(
    (config: WorkRestConfig) => {
      setDraftId(null);
      if (isDraft) return;
      const id = Date.now();
      setRecords((cur) => startRecord(cur, createRecord(id, config)));
      setCurrentId(id);
    },
    [isDraft],
  );

  /** 設定を変えたとき。書き始めた記録は窓の数を合わせ、終わった記録は閉じる */
  const configure = useCallback(
    (config: WorkRestConfig) => {
      if (!isDraft) {
        setCurrentId(null);
        return;
      }
      setRecords((cur) =>
        cur.map((r) => (r.id === currentId ? resizeRecord(r, config) : r)),
      );
    },
    [isDraft, currentId],
  );

  const update = useCallback(
    (id: number, fn: (r: TimerRecord) => TimerRecord) =>
      setRecords((cur) => cur.map((r) => (r.id === id ? fn(r) : r))),
    [],
  );

  const remove = useCallback(
    (id: number) => setRecords((cur) => cur.filter((r) => r.id !== id)),
    [],
  );

  const close = useCallback(() => setCurrentId(null), []);

  return {
    records,
    current: records.find((r) => r.id === currentId) ?? null,
    isDraft,
    saveFailed,
    create,
    begin,
    configure,
    update,
    remove,
    select: setCurrentId,
    close,
  };
}
