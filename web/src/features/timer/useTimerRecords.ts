import { useCallback, useEffect, useState } from 'react';
import {
  createRecord,
  parseRecords,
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
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(key, serializeRecords(records));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [key, records]);

  const begin = useCallback((config: WorkRestConfig): number => {
    const id = Date.now();
    setRecords((cur) => startRecord(cur, createRecord(id, config)));
    setCurrentId(id);
    return id;
  }, []);

  const update = useCallback(
    (id: number, fn: (r: TimerRecord) => TimerRecord) =>
      setRecords((cur) => cur.map((r) => (r.id === id ? fn(r) : r))),
    [],
  );

  const remove = useCallback(
    (id: number) => setRecords((cur) => cur.filter((r) => r.id !== id)),
    [],
  );

  return {
    records,
    current: records.find((r) => r.id === currentId) ?? null,
    saveFailed,
    begin,
    update,
    remove,
    select: setCurrentId,
  };
}
