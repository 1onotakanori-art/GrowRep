import { describe, it, expect } from 'vitest';
import {
  buildHeatmap,
  computeActivityStats,
  countByDay,
  levelOf,
  shiftDateKey,
  type ActivityEntry,
} from '../activity-log';

/** JST の日時（例: '2026-11-29T23:30'）から ms を作る。 */
const jst = (s: string) => new Date(`${s}:00+09:00`).getTime();
const entry = (
  s: string,
  exerciseType = 'pushup',
  kind: ActivityEntry['kind'] = 'free',
): ActivityEntry => ({ t: jst(s), exerciseType, kind });

describe('shiftDateKey', () => {
  it('月・年をまたいで日付をずらす', () => {
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('countByDay', () => {
  it('JST の暦日でまとめる（UTC では前日でも JST の日付に入る）', () => {
    const counts = countByDay([
      entry('2026-11-29T00:30'), // UTC では 11/28
      entry('2026-11-29T23:59'),
      entry('2026-11-30T08:00'),
      { t: 0, exerciseType: 'x', kind: 'free' }, // 時刻未確定は数えない
    ]);
    expect(Object.fromEntries(counts)).toEqual({
      '2026-11-29': 2,
      '2026-11-30': 1,
    });
  });
});

describe('computeActivityStats', () => {
  const now = new Date(jst('2026-11-30T12:00'));

  it('今日まで続く連続日数・最長・投稿数・種目数', () => {
    const stats = computeActivityStats(
      [
        entry('2026-11-20T10:00'),
        entry('2026-11-21T10:00'),
        entry('2026-11-22T10:00'),
        entry('2026-11-23T10:00'), // ここまで 4 日連続
        entry('2026-11-28T10:00', 'squat'),
        entry('2026-11-29T10:00', 'squat'),
        entry('2026-11-30T09:00', 'squat'),
        entry('2026-11-30T10:00', 'squat', 'dropset'), // 同じ key でも別種目
      ],
      now,
    );
    expect(stats).toEqual({
      currentStreak: 3,
      longestStreak: 4,
      totalPosts: 8,
      activeDays: 7,
      exerciseCount: 3,
    });
  });

  it('今日が未投稿でも昨日まで続いていれば連続は残る', () => {
    const stats = computeActivityStats(
      [entry('2026-11-28T10:00'), entry('2026-11-29T22:00')],
      now,
    );
    expect(stats.currentStreak).toBe(2);
  });

  it('昨日も投稿が無ければ連続は 0', () => {
    const stats = computeActivityStats([entry('2026-11-28T10:00')], now);
    expect(stats.currentStreak).toBe(0);
    expect(stats.longestStreak).toBe(1);
  });

  it('投稿が無ければすべて 0', () => {
    expect(computeActivityStats([], now)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      totalPosts: 0,
      activeDays: 0,
      exerciseCount: 0,
    });
  });
});

describe('levelOf', () => {
  it('最大値に対する割合で 1〜4。最大が小さくても 1 件で最濃にしない', () => {
    expect(levelOf(0, 10)).toBe(0);
    expect(levelOf(1, 1)).toBe(1);
    expect(levelOf(1, 10)).toBe(1);
    expect(levelOf(5, 10)).toBe(2);
    expect(levelOf(7, 10)).toBe(3);
    expect(levelOf(10, 10)).toBe(4);
  });
});

describe('buildHeatmap', () => {
  // 2026-11-26 は木曜
  const now = new Date(jst('2026-11-26T12:00'));

  it('最後の列は今日を含む週（月曜始まり）で、今日より後は future', () => {
    const cols = buildHeatmap(new Map([['2026-11-26', 2]]), now, 4);
    expect(cols).toHaveLength(4);
    const last = cols[3].cells;
    expect(last[0].dateKey).toBe('2026-11-23'); // 月
    expect(last[3]).toMatchObject({ dateKey: '2026-11-26', count: 2, future: false });
    expect(last[4].future).toBe(true);
    expect(last[6].dateKey).toBe('2026-11-29'); // 日
    expect(cols[0].cells[0].dateKey).toBe('2026-11-02');
  });

  it('月が変わる週に月のラベル。先頭の列は次のラベルと近ければ消す', () => {
    const cols = buildHeatmap(new Map(), new Date(jst('2026-12-10T12:00')), 6);
    // 列の月曜: 11/2, 11/9, 11/16, 11/23, 11/30, 12/7
    expect(cols.map((c) => c.monthLabel)).toEqual([11, null, null, null, null, 12]);

    const short = buildHeatmap(new Map(), new Date(jst('2026-12-10T12:00')), 3);
    // 列の月曜: 11/23, 11/30, 12/7 → 先頭の 11 は 12 と近いので消す
    expect(short.map((c) => c.monthLabel)).toEqual([null, null, 12]);
  });
});
