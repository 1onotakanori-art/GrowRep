import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WORK_REST,
  REST_MIN,
  SETS_MAX,
  WORK_REST_TONES,
  normalizeWorkRest,
  prepSoundForStep,
  workRestEvents,
  workRestStateAt,
  workRestTotalSeconds,
} from '../work-rest';
import { PREP_SECONDS, normalizeConfig } from '../timer-audio';

// 4min連続のルール: 1分 → 10秒休憩 を4セット（最後のセットの後に休憩は無い）
const FOUR_MIN = { workSeconds: 60, restSeconds: 10, sets: 4 };

describe('normalizeWorkRest', () => {
  it('既定は 60秒 / 10秒 / 4セット', () => {
    expect(normalizeWorkRest(undefined)).toEqual(DEFAULT_WORK_REST);
    expect(DEFAULT_WORK_REST).toEqual(FOUR_MIN);
  });

  it('範囲外・NaN を丸める', () => {
    expect(
      normalizeWorkRest({ workSeconds: 59.6, restSeconds: 0, sets: 999 }),
    ).toEqual({ workSeconds: 60, restSeconds: REST_MIN, sets: SETS_MAX });
    expect(normalizeWorkRest({ workSeconds: Number.NaN })).toEqual(DEFAULT_WORK_REST);
  });
});

describe('workRestTotalSeconds', () => {
  it('最後のセットの後のレストは数えない（4min連続 = 4:30）', () => {
    expect(workRestTotalSeconds(FOUR_MIN)).toBe(4 * 60 + 3 * 10);
    expect(workRestTotalSeconds({ workSeconds: 30, restSeconds: 15, sets: 1 })).toBe(30);
  });
});

describe('workRestStateAt', () => {
  const at = (sec: number) => workRestStateAt(sec * 1000, FOUR_MIN);

  it('開始直後はセット1のトレーニングで残り60秒', () => {
    expect(at(0)).toEqual({ segment: 'work', set: 1, totalSets: 4, remainingSeconds: 60 });
    expect(at(0.5).remainingSeconds).toBe(60);
    expect(at(59.5)).toMatchObject({ segment: 'work', set: 1, remainingSeconds: 1 });
  });

  it('60秒でレストへ。レストは直前のセット番号のまま', () => {
    expect(at(60)).toMatchObject({ segment: 'rest', set: 1, remainingSeconds: 10 });
    expect(at(67.2)).toMatchObject({ segment: 'rest', set: 1, remainingSeconds: 3 });
  });

  it('70秒でセット2のトレーニング', () => {
    expect(at(70)).toMatchObject({ segment: 'work', set: 2, remainingSeconds: 60 });
  });

  it('セット4のトレーニングが終わったら完了（その後のレストは無い）', () => {
    expect(at(210)).toMatchObject({ segment: 'work', set: 4, remainingSeconds: 60 });
    expect(at(269.9)).toMatchObject({ segment: 'work', set: 4, remainingSeconds: 1 });
    expect(at(270)).toEqual({ segment: 'done', set: 4, totalSets: 4, remainingSeconds: 0 });
  });
});

describe('workRestEvents（鳴らす音と時刻）', () => {
  it('4min連続: 開始・終了・レスト終了前3秒・最後の終了', () => {
    const events = workRestEvents(FOUR_MIN);
    const signals = events.filter((e) => e.kind !== 'tick');
    expect(signals.slice(0, 9)).toEqual([
      { at: 0, kind: 'workStart' },
      { at: 57, kind: 'workCountdown' },
      { at: 58, kind: 'workCountdown' },
      { at: 59, kind: 'workCountdown' },
      { at: 60, kind: 'workEnd' },
      { at: 67, kind: 'restCountdown' },
      { at: 68, kind: 'restCountdown' },
      { at: 69, kind: 'restCountdown' },
      { at: 70, kind: 'workStart' },
    ]);
    expect(events[events.length - 1]).toEqual({ at: 270, kind: 'finish' });
    expect(events.filter((e) => e.kind === 'workStart')).toHaveLength(4);
    expect(events.filter((e) => e.kind === 'workEnd')).toHaveLength(3);
    expect(events.filter((e) => e.kind === 'finish')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'restCountdown')).toHaveLength(9);
    expect(events.filter((e) => e.kind === 'workCountdown')).toHaveLength(12);
  });

  it('最初から最後まで、毎秒ちょうど1つずつ時刻順に鳴る', () => {
    const ats = workRestEvents(FOUR_MIN).map((e) => e.at);
    expect(ats).toEqual(Array.from({ length: 271 }, (_, i) => i));
  });

  it('合図とカウントダウン以外の秒はチック（トレーニング中もレスト中も）', () => {
    const kindAt = (sec: number) => workRestEvents(FOUR_MIN)[sec].kind;
    expect([1, 30, 56].map(kindAt)).toEqual(['tick', 'tick', 'tick']);
    expect([61, 66].map(kindAt)).toEqual(['tick', 'tick']);
  });

  it('レストが3秒未満なら、終了の音と重ならない分だけ数える', () => {
    const events = workRestEvents({ workSeconds: 20, restSeconds: 2, sets: 2 }).filter(
      (e) => e.kind !== 'tick' && e.kind !== 'workCountdown',
    );
    expect(events).toEqual([
      { at: 0, kind: 'workStart' },
      { at: 20, kind: 'workEnd' },
      { at: 21, kind: 'restCountdown' },
      { at: 22, kind: 'workStart' },
      { at: 42, kind: 'finish' },
    ]);
  });

  it('1セットだけなら、開始・最後の3カウント・終了でレストの音は無い', () => {
    expect(workRestEvents({ workSeconds: 5, restSeconds: 10, sets: 1 })).toEqual([
      { at: 0, kind: 'workStart' },
      { at: 1, kind: 'tick' },
      { at: 2, kind: 'workCountdown' },
      { at: 3, kind: 'workCountdown' },
      { at: 4, kind: 'workCountdown' },
      { at: 5, kind: 'finish' },
    ]);
  });
});

describe('準備時間の音', () => {
  it('最後の3秒（残り3・2・1）だけレスト終了と同じカウントダウン音', () => {
    const kinds = Array.from({ length: PREP_SECONDS - 1 }, (_, i) =>
      prepSoundForStep(i + 1, PREP_SECONDS),
    );
    expect(kinds).toEqual([
      'countdown', 'countdown', 'countdown', 'countdown', 'countdown', 'countdown',
      'restCountdown', 'restCountdown', 'restCountdown',
    ]);
  });
});

describe('音色', () => {
  it('開始は上がる音、終了は下がる音で聞き分けられる', () => {
    const [s1, s2] = WORK_REST_TONES.workStart;
    const [e1, e2] = WORK_REST_TONES.workEnd;
    expect(s2.frequency).toBeGreaterThan(s1.frequency);
    expect(e2.frequency).toBeLessThan(e1.frequency);
  });

  it('既存の音（440 / 660 / 880Hz の sine）と重ならない', () => {
    Object.values(WORK_REST_TONES)
      .flat()
      .forEach((p) => {
        expect([440, 660, 880]).not.toContain(p.frequency);
      });
    expect(WORK_REST_TONES.restCountdown[0].type).not.toBe('sine');
    expect(WORK_REST_TONES.workCountdown[0].type).not.toBe('sine');
  });

  it('レスト前のカウントダウンは、トレーニング前より低い', () => {
    expect(WORK_REST_TONES.workCountdown[0].frequency).toBeLessThan(
      WORK_REST_TONES.restCountdown[0].frequency,
    );
  });
});

describe('normalizeConfig（インターバルモード）', () => {
  it('workrest は秒数・セット数も正規化して持つ', () => {
    expect(
      normalizeConfig({
        mode: 'workrest',
        intervalSeconds: 3,
        bpm: 60,
        workRest: { workSeconds: 1, restSeconds: 10, sets: 4 },
      }).workRest,
    ).toEqual({ workSeconds: 5, restSeconds: 10, sets: 4 });
  });

  it('workrest で設定が無ければ既定（60秒 / 10秒 / 4セット）', () => {
    expect(
      normalizeConfig({ mode: 'workrest', intervalSeconds: 3, bpm: 60 }).workRest,
    ).toEqual(DEFAULT_WORK_REST);
  });
});
