import { describe, it, expect } from 'vitest';
import { defaultMemberUid, sortYearsDesc, toYearSummary, type YearMember } from '../year-summary';
import { renderYearCardSvg, wrap } from '../year-card-svg';

const member = (uid: string, userName: string, over: Partial<YearMember> = {}): YearMember => ({
  uid,
  userName,
  year: 2026,
  firstPostDate: '2026-03-16',
  activity: {
    posts: 567,
    postsRank: 1,
    activeDays: 158,
    activeDaysRank: 2,
    longestStreak: 7,
    longestStreakRank: 4,
    monthly: [0, 0, 12, 18, 18, 27, 40, 50, 50, 90, 100, 30],
    peakMonth: 11,
  },
  exercises: {
    kinds: 93,
    top: { name: 'プッシュアップ(レイド)', unit: '回', posts: 31, total: 275, best: 51 },
    personalBests: {
      total: 125,
      rank: 1,
      top: [{ name: '懸垂', unit: '回', count: 5, from: 9, to: 14 }],
    },
  },
  radar: [
    { id: 'chestShoulder', label: '胸肩', score: 57, raw: 50, exercises: 36 },
    { id: 'arm', label: '腕', score: 47, raw: 43, exercises: 37 },
    { id: 'abs', label: '腹', score: 43, raw: 40, exercises: 25 },
    { id: 'leg', label: '脚', score: 56, raw: 49, exercises: 14 },
    { id: 'back', label: '背中', score: null, raw: null, exercises: 0 },
  ],
  weekly: { monthlyChamps: 0, monthsDecided: 9, champWeeks: 4, confirmedWeeks: 39 },
  daily: { clearDays: 30 },
  social: { exercisesCreated: 34 },
  ...over,
});

describe('年間の振り返り', () => {
  it('最初に開くのは自分、いなければ先頭', () => {
    const ms = [member('a', 'A'), member('b', 'B')];
    expect(defaultMemberUid(ms, 'b')).toBe('b');
    expect(defaultMemberUid(ms, 'x')).toBe('a');
    expect(defaultMemberUid([], 'b')).toBeNull();
  });

  it('年は新しい順・重複なし', () => {
    expect(sortYearsDesc([2026, 2027, 2026])).toEqual([2027, 2026]);
  });

  it('壊れたドキュメントは null', () => {
    expect(toYearSummary('2026', undefined)).toBeNull();
    expect(toYearSummary('2026', { year: 2026 })).toBeNull();
    expect(toYearSummary('2026', { members: [] })?.year).toBe(2026);
  });

  it('開きかっこを行末に残さない', () => {
    expect(wrap('プッシュアップ(レイド)', 8)).toEqual(['プッシュアップ', '(レイド)']);
  });

  it('カードの SVG に数値が入り、名前はエスケープされる', () => {
    const svg = renderYearCardSvg(member('a', '<A&B>'), '2026.1.24 – 12.31');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('&lt;A&amp;B&gt;');
    expect(svg).not.toContain('<A&B>');
    expect(svg).toContain('567');
    expect(svg).toContain('自己ベスト更新');
    expect(svg).toContain('記録なし');
    expect(svg).toContain('2026.1.24 – 12.31');
  });

  it('ライトテーマは明るい背景、数字と単位は同じ <text> に入る', () => {
    const light = renderYearCardSvg(member('a', 'A'), '2026', 'light');
    const dark = renderYearCardSvg(member('a', 'A'), '2026', 'dark');
    expect(light).toContain('fill="#f4f5fb"');
    expect(dark).toContain('fill="#0f1220"');
    expect(light).toMatch(/<tspan[^>]*>567<\/tspan><tspan[^>]*dx="6"[^>]*>回<\/tspan>/);
  });
});
