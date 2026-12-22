import { describe, expect, it } from 'vitest';
import {
  REPS_MAX,
  TIMER_RECORDS_MAX,
  addReps,
  createRecord,
  isEmptyRecord,
  parseRecords,
  parseReps,
  previousReps,
  serializeRecords,
  setReps,
  startRecord,
  totalReps,
} from '../timer-records';

const CONFIG = { workSeconds: 60, restSeconds: 10, sets: 4 };

describe('回数の入力', () => {
  it('セット数ぶんの空欄から始まる', () => {
    const r = createRecord(1, CONFIG);
    expect(r.reps).toEqual([null, null, null, null]);
    expect(isEmptyRecord(r)).toBe(true);
  });

  it('＋／−は未記入を0とみなし、範囲内に収める', () => {
    const r = createRecord(1, CONFIG);
    expect(addReps(r, 1, 10).reps).toEqual([null, 10, null, null]);
    expect(addReps(r, 0, -1).reps[0]).toBe(0);
    expect(addReps(setReps(r, 0, REPS_MAX), 0, 5).reps[0]).toBe(REPS_MAX);
  });

  it('文字の入力は数字だけ読み、空なら未記入に戻す', () => {
    expect(parseReps('12')).toBe(12);
    expect(parseReps('１２')).toBe(12);
    expect(parseReps('')).toBeNull();
    expect(parseReps('abc')).toBeNull();
    expect(parseReps('12345')).toBe(REPS_MAX);
  });

  it('「前と同じ」は直近の記入済みセットを使う', () => {
    const r = setReps(createRecord(1, CONFIG), 0, 15);
    expect(previousReps(r, 0)).toBeNull();
    expect(previousReps(r, 2)).toBe(15);
  });

  it('合計は未記入を数えない。0回は記入済み扱い', () => {
    const r = setReps(setReps(createRecord(1, CONFIG), 0, 15), 2, 10);
    expect(totalReps(r)).toBe(25);
    expect(isEmptyRecord(setReps(createRecord(1, CONFIG), 0, 0))).toBe(false);
  });
});

describe('保存', () => {
  it('保存して読み直しても同じ。空の記録は保存しない', () => {
    const a = { ...setReps(createRecord(2, CONFIG), 0, 15), note: '懸垂 +5kg' };
    const empty = createRecord(1, CONFIG);
    expect(parseRecords(serializeRecords([a, empty]))).toEqual([a]);
  });

  it('スタートし直しても書いた記録は残り、空の記録だけ消える', () => {
    const written = setReps(createRecord(1, CONFIG), 0, 15);
    const empty = createRecord(2, CONFIG);
    const next = createRecord(3, CONFIG);
    expect(startRecord([empty, written], next)).toEqual([next, written]);
  });

  it('上限を超えたら古いものから消える', () => {
    const many = Array.from({ length: TIMER_RECORDS_MAX }, (_, i) =>
      setReps(createRecord(1000 - i, CONFIG), 0, 1),
    );
    const out = startRecord(many, createRecord(2000, CONFIG));
    expect(out).toHaveLength(TIMER_RECORDS_MAX);
    expect(out[0].id).toBe(2000);
  });

  it('壊れたデータでも落ちない', () => {
    expect(parseRecords(null)).toEqual([]);
    expect(parseRecords('{')).toEqual([]);
    expect(parseRecords('{}')).toEqual([]);
    const [r, ...rest] = parseRecords(
      JSON.stringify([null, { id: 'x' }, { id: 5, config: CONFIG, reps: [8, 'a', -3] }]),
    );
    expect(rest).toEqual([]);
    expect(r.reps).toEqual([8, null, 3, null]);
    expect(r.note).toBe('');
  });
});
