// =====================================================================
// インターバル（トレーニング／レストを交互に自動で進める）— 純粋ロジック
//
// タイマーの3モードのうちの1つ（web 版のみ。app.js には無い）:
//   ノーマル   … N秒ごとに1回（旧「インターバル」。app.js と同じ挙動）
//   インターバル … トレーニング秒 → レスト秒 を指定セット数くり返す（このファイル）
//   BPM        … テンポの1拍ごとに1回
//
// 例: 4min連続（1分 → 10秒休憩 を4セット。最後のセットの後に休憩は無い）
//   トレーニング 60秒 / レスト 10秒 / 4セット → 合計 4:30
//
// 音（いずれも既存のチック・ビープ・準備カウントダウンと聞き分けられる音色）:
//   workStart     … トレーニング開始。上がる2音
//   workEnd       … トレーニング終了（レストへ）。下がる2音
//   finish        … 最後のセットの終了。下がる3音で長め
//   restCountdown … レスト終了の3秒前から 3・2・1 と鳴る高く短い音
//                    （準備時間の最後の3秒も同じ音にして、開始の合図をそろえる）
//   workCountdown … トレーニング終了の3秒前から 3・2・1 と鳴る低く短い音
//   tick          … それ以外の毎秒。ノーマルモードのチックと同じ音
//
// 音の再生とスケジュールは timer-audio.ts の IntervalTimerEngine 側。
// =====================================================================

export interface WorkRestConfig {
  /** トレーニング（1セット）の秒数 */
  workSeconds: number;
  /** セット間のレスト秒数（最後のセットの後には入らない） */
  restSeconds: number;
  /** セット数 */
  sets: number;
}

export const WORK_MIN = 5;
export const WORK_MAX = 600;
export const REST_MIN = 1;
export const REST_MAX = 300;
export const SETS_MIN = 1;
export const SETS_MAX = 30;

export const DEFAULT_WORK_REST: WorkRestConfig = {
  workSeconds: 60,
  restSeconds: 10,
  sets: 4,
};

/** 区間が終わる前（と準備の最後）にカウントダウン音を鳴らす秒数 */
export const COUNTDOWN_LAST_SECONDS = 3;

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** 範囲外・NaN を丸める */
export function normalizeWorkRest(c?: Partial<WorkRestConfig> | null): WorkRestConfig {
  return {
    workSeconds: clampInt(c?.workSeconds, WORK_MIN, WORK_MAX, DEFAULT_WORK_REST.workSeconds),
    restSeconds: clampInt(c?.restSeconds, REST_MIN, REST_MAX, DEFAULT_WORK_REST.restSeconds),
    sets: clampInt(c?.sets, SETS_MIN, SETS_MAX, DEFAULT_WORK_REST.sets),
  };
}

/** 全体の秒数（最後のセットの後のレストは含まない） */
export function workRestTotalSeconds(c: WorkRestConfig): number {
  const { workSeconds, restSeconds, sets } = normalizeWorkRest(c);
  return sets * workSeconds + (sets - 1) * restSeconds;
}

export type WorkRestSegment = 'work' | 'rest' | 'done';

export interface WorkRestState {
  segment: WorkRestSegment;
  /** 今のセット（1起点）。レスト中は「直前に終えたセット」 */
  set: number;
  totalSets: number;
  /** 今の区間の残り秒（切り上げ。区間の頭ではその区間の秒数そのもの） */
  remainingSeconds: number;
}

/** 開始（準備明け）からの経過ミリ秒 → 今どの区間か */
export function workRestStateAt(elapsedMs: number, config: WorkRestConfig): WorkRestState {
  const c = normalizeWorkRest(config);
  const t = Math.max(0, elapsedMs) / 1000;
  const total = workRestTotalSeconds(c);
  if (t >= total) {
    return { segment: 'done', set: c.sets, totalSets: c.sets, remainingSeconds: 0 };
  }
  const cycle = c.workSeconds + c.restSeconds;
  const i = Math.floor(t / cycle);
  const off = t - i * cycle;
  if (off < c.workSeconds) {
    return {
      segment: 'work',
      set: i + 1,
      totalSets: c.sets,
      remainingSeconds: Math.ceil(c.workSeconds - off),
    };
  }
  return {
    segment: 'rest',
    set: i + 1,
    totalSets: c.sets,
    remainingSeconds: Math.ceil(cycle - off),
  };
}

export type WorkRestSound =
  | 'workStart'
  | 'workEnd'
  | 'finish'
  | 'restCountdown'
  | 'workCountdown';

export interface WorkRestEvent {
  /** 開始（準備明け）からの秒 */
  at: number;
  /** tick は既存のチック音（timer-audio.ts の TICK_SOUND）で鳴らす */
  kind: WorkRestSound | 'tick';
}

/**
 * 鳴らす音の一覧（時刻順）。毎秒かならず1つ鳴る。
 * 区間の境目は合図、終わる前の3秒はカウントダウン、残りはチック。
 * 区間が3秒以下のときは、始まりの合図と重ならない分だけ数える。
 */
export function workRestEvents(config: WorkRestConfig): WorkRestEvent[] {
  const c = normalizeWorkRest(config);
  const cycle = c.workSeconds + c.restSeconds;
  const events: WorkRestEvent[] = [];
  // 区間の頭（合図が鳴る秒）を除いた、1秒ごとの音
  const pushSeconds = (
    start: number,
    seconds: number,
    countdown: 'workCountdown' | 'restCountdown',
  ) => {
    for (let s = 1; s < seconds; s++) {
      events.push({
        at: start + s,
        kind: seconds - s <= COUNTDOWN_LAST_SECONDS ? countdown : 'tick',
      });
    }
  };
  for (let i = 0; i < c.sets; i++) {
    const start = i * cycle;
    const end = start + c.workSeconds;
    events.push({ at: start, kind: 'workStart' });
    pushSeconds(start, c.workSeconds, 'workCountdown');
    if (i === c.sets - 1) {
      events.push({ at: end, kind: 'finish' });
      break;
    }
    events.push({ at: end, kind: 'workEnd' });
    pushSeconds(end, c.restSeconds, 'restCountdown');
  }
  return events;
}

/**
 * 準備時間の刻み（1〜prepSeconds-1）に鳴らす音。
 * 最後の3秒だけレスト終了と同じカウントダウン音にする。
 */
export function prepSoundForStep(
  step: number,
  prepSeconds: number,
): 'countdown' | 'restCountdown' {
  return step >= prepSeconds - COUNTDOWN_LAST_SECONDS ? 'restCountdown' : 'countdown';
}

// ---------------------------------------------------------------------
// 音色
// ---------------------------------------------------------------------
export interface TonePart {
  frequency: number;
  /** 秒 */
  duration: number;
  /** 合図の頭からのずれ（秒） */
  offset: number;
  /** 0-1 */
  volume: number;
  type: OscillatorType;
}

/**
 * 既存の音は sine の 440 / 660 / 880Hz 単音。それと混ざらないよう、
 * 開始・終了は2〜3音の上がり下がり、カウントダウンは矩形波にする
 * （レスト明けは高く、トレーニング明けはその1オクターブ下）。
 */
export const WORK_REST_TONES: Record<WorkRestSound, TonePart[]> = {
  // ピッ・ピッ・ピッ（高く短い矩形波）
  restCountdown: [{ frequency: 1175, duration: 0.15, offset: 0, volume: 0.35, type: 'square' }],
  // ブッ・ブッ・ブッ（低く短い矩形波）
  workCountdown: [{ frequency: 587, duration: 0.15, offset: 0, volume: 0.35, type: 'square' }],
  // ピッ↗ポーン（ド → ソ）
  workStart: [
    { frequency: 1047, duration: 0.18, offset: 0, volume: 1, type: 'sine' },
    { frequency: 1568, duration: 0.6, offset: 0.16, volume: 1, type: 'sine' },
  ],
  // ポッ↘ポーン（ソ → 低いソ）
  workEnd: [
    { frequency: 1568, duration: 0.18, offset: 0, volume: 1, type: 'triangle' },
    { frequency: 784, duration: 0.6, offset: 0.16, volume: 1, type: 'triangle' },
  ],
  // 最後のセットの終わり: 3音で下がって長く伸ばす
  finish: [
    { frequency: 1568, duration: 0.18, offset: 0, volume: 1, type: 'triangle' },
    { frequency: 1175, duration: 0.18, offset: 0.18, volume: 1, type: 'triangle' },
    { frequency: 784, duration: 1.1, offset: 0.36, volume: 1, type: 'triangle' },
  ],
};
