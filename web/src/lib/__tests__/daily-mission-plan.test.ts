import { describe, it, expect } from 'vitest';
import {
  resolvePlannedDailyKey,
  sanitizeDailyMissionPlan,
} from '../daily-mission';
import type { FreeExerciseMap } from '../types';

const exercises = {
  squat: { name: 'スクワット' },
  pushup: { name: '腕立て', excludeFromDaily: true },
  sprint: { name: 'タイムアタック', barbarian: true },
} as unknown as FreeExerciseMap;

describe('sanitizeDailyMissionPlan', () => {
  it('日付キーと種目キーの組だけを残す', () => {
    expect(
      sanitizeDailyMissionPlan({
        '2026-12-21': 'squat',
        '2026-12-22': '',
        'bad-key': 'squat',
        '2026-12-23': 3,
      }),
    ).toEqual({ '2026-12-21': 'squat' });
  });

  it('予定表が無ければ空', () => {
    expect(sanitizeDailyMissionPlan(undefined)).toEqual({});
    expect(sanitizeDailyMissionPlan('x')).toEqual({});
  });
});

describe('resolvePlannedDailyKey', () => {
  const plan = {
    '2026-12-21': 'squat',
    '2026-12-22': 'pushup',
    '2026-12-23': 'sprint',
    '2026-12-24': 'deleted',
  };

  it('運営が決めた日はその種目', () => {
    expect(resolvePlannedDailyKey(plan, '2026-12-21', exercises)).toBe('squat');
  });

  it('デイリー除外の種目でも運営が決めたなら使う', () => {
    expect(resolvePlannedDailyKey(plan, '2026-12-22', exercises)).toBe('pushup');
  });

  it('バーバリアン・消えた種目・予定の無い日は抽選に戻す（null）', () => {
    expect(resolvePlannedDailyKey(plan, '2026-12-23', exercises)).toBeNull();
    expect(resolvePlannedDailyKey(plan, '2026-12-24', exercises)).toBeNull();
    expect(resolvePlannedDailyKey(plan, '2026-12-25', exercises)).toBeNull();
  });
});
