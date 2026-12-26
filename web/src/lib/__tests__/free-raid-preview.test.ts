import { describe, it, expect } from 'vitest';
import {
  buildFreeRaidState,
  defaultFreeRaidConfig,
  isFreeRaidOpen,
  resolveFreeRaidExercises,
} from '../free-raid';
import {
  addPreviewPosts,
  previewInput,
  previewNow,
  runPreviewAction,
  type PreviewAction,
} from '../free-raid-preview';
import type { FreeExerciseMap } from '../types';

const ex = (name: string) => ({ name, rule: '', icon: '', tags: [], barbarian: false });
const EXERCISES: FreeExerciseMap = {
  p: ex('プッシュアップ(レイド)'),
  d: ex('ディップス(レイド)'),
  c: ex('懸垂(レイド)'),
  k: ex('膝コロ'),
  s: ex('スクワット(レイド)'),
};
const CONFIG = { ...defaultFreeRaidConfig(), recastFrom: null };
const act = (a: PreviewAction) => runPreviewAction(a, EXERCISES);
const state = () =>
  buildFreeRaidState({
    ...previewInput({}, CONFIG),
    userId: 'me',
    exercises: resolveFreeRaidExercises(EXERCISES, CONFIG),
  });

describe('年末年始レイドの下見', () => {
  it('練習の投稿でも、本番と同じ計算で体力が減る', () => {
    act('reset');
    expect(state()).toMatchObject({ remaining: 10000, waiting: false, dateKey: '2026-12-26' });
    addPreviewPosts('me', 'p', [10, 10]); // 20回 × 2 × 弱点1.2
    expect(state().me.points).toBe(48);
    expect(state().attacks).toHaveLength(1);
    act('friends'); // 3人そろって総攻撃
    const s = state();
    expect(s.today).toMatchObject({ raiders: 3, rally: true });
    expect(s.me.points).toBe(52.8);
  });
  it('時間を進めると体力が戻る', () => {
    const before = state().remaining;
    act('sleep');
    expect(state().remaining - before).toBeCloseTo(40, 0);
  });
  it('削り続けると倒せて、何度進めても期間の外には出ない', () => {
    for (let i = 0; i < 6; i++) act('big');
    expect(state()).toMatchObject({ cleared: true, remaining: 0 });
    for (let i = 0; i < 60; i++) act('sleep');
    expect(isFreeRaidOpen(previewNow())).toBe(true);
  });
  it('朝7:00前の画面に切り替えられ、最初に戻せる', () => {
    act('before');
    expect(state()).toMatchObject({ waiting: true, remaining: 10000 });
    act('friends');
    expect(state().waiting).toBe(false);
    act('reset');
    expect(state()).toMatchObject({ waiting: false, remaining: 10000, points: 0 });
  });
});
