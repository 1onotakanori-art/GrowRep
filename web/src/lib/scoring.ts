// =====================================================================
// 得点計算ロジック（純粋関数）
// ⚠️ 既存 app.js の getAllUsersScoresFree / getAllUsersScoresWeekly の
//    集計部分のミラー。%換算・バーバリアン・下位3採用・ストリークの
//    計算式を変更しないこと（両アプリでランキングが一致する必要がある）。
// =====================================================================
import { isWeekdayJST, weekdayIndexJST } from './time-jst';
import {
  adoptContinuousSets,
  continuousKeysOf,
  type ScoredSet,
  type SetBase,
  type SetItem,
} from './continuous-set';
import type { FreeExerciseMap, WeeklyConfig } from './types';

export interface PostInput {
  userId: string;
  exerciseType: string;
  value: number;
  timestamp?: Date | null;
  /** 連続種目の1周のID（まとめて投稿したときだけ） */
  setId?: string | null;
}

export interface UserRecord {
  userName: string;
  exercises: Record<string, number>; // 種目キー → ベスト記録値
  scores: Record<string, number>; // 種目キー → %スコア
  totalScore: number;
  streakDays?: number;
  streakBonus?: number;
  postedDays?: Set<number>;
  /** 連続種目の週だけ: この週のセット（古い順）。adopted が得点に使うセット */
  sets?: ScoredSet[];
}

export type UserRecords = Record<string, UserRecord>;

/** 偏差値。app.js: calculateDeviation */
export function calculateDeviation(
  score: number,
  mean: number,
  stdDev: number,
): number {
  if (stdDev === 0) return 50;
  return 50 + (10 * (score - mean)) / stdDev;
}

/**
 * 下位 keep 件のみ採用して合計。4種目以上のとき自分の最高%を1つ切り捨てる。
 * app.js: sumAdoptedScores
 */
export function sumAdoptedScores(scoreValues: number[], keep = 3): number {
  const vals = (scoreValues || []).map((v) =>
    typeof v === 'number' && isFinite(v) ? v : 0,
  );
  if (vals.length <= keep) return vals.reduce((s, v) => s + v, 0);
  const asc = [...vals].sort((a, b) => a - b);
  return asc.slice(0, keep).reduce((s, v) => s + v, 0);
}

/** 平日インデックス集合から最長連続日数。app.js: longestConsecutiveDays */
export function longestConsecutiveDays(
  indices: Set<number> | number[],
): number {
  const set = indices instanceof Set ? indices : new Set(indices || []);
  let best = 0;
  let run = 0;
  for (let i = 0; i <= 4; i++) {
    if (set.has(i)) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}

/** ストリーク加点。app.js: computeStreakBonus */
export function computeStreakBonus(
  streakDays: number,
  cfg: Partial<Pick<WeeklyConfig, 'streakBonusPerDay' | 'streakBonusCap'>> = {},
): number {
  const perDay = cfg.streakBonusPerDay != null ? cfg.streakBonusPerDay : 3;
  const cap = cfg.streakBonusCap != null ? cfg.streakBonusCap : 15;
  return Math.min(streakDays * perDay, cap);
}

/** 種目ごとにベスト記録を反映（バーバリアンは最小、通常は最大）。 */
function applyBest(
  rec: UserRecord,
  exerciseType: string,
  value: number,
  isBarbarian: boolean,
): void {
  if (isBarbarian) {
    if (
      rec.exercises[exerciseType] === undefined ||
      rec.exercises[exerciseType] > value
    ) {
      rec.exercises[exerciseType] = value;
    }
  } else {
    if (!rec.exercises[exerciseType] || rec.exercises[exerciseType] < value) {
      rec.exercises[exerciseType] = value;
    }
  }
}

/**
 * 種目ごとの%スコアを計算して各ユーザーに書き込む。addToTotal で合計に加算するか制御。
 * base は連続種目の100%の基準（採用されなかったセットの記録も含む最高）。
 */
function computePercentages(
  userRecords: UserRecords,
  exerciseKeys: string[],
  freeExercises: FreeExerciseMap,
  addToTotal: boolean,
  base: SetBase = {},
): void {
  exerciseKeys.forEach((exercise) => {
    const isBarbarian = !!(
      freeExercises[exercise] && freeExercises[exercise].barbarian
    );

    if (isBarbarian) {
      let minVal = base[exercise] ?? Infinity;
      Object.values(userRecords).forEach((user) => {
        const val = user.exercises[exercise];
        if (val !== undefined && val > 0 && val < minVal) minVal = val;
      });
      Object.values(userRecords).forEach((user) => {
        const val = user.exercises[exercise];
        const pct =
          val !== undefined && val > 0 && minVal !== Infinity
            ? (minVal / val) * 100
            : 0;
        user.scores[exercise] = pct;
        if (addToTotal) user.totalScore += pct;
      });
    } else {
      let maxVal = base[exercise] ?? 0;
      Object.values(userRecords).forEach((user) => {
        const val = user.exercises[exercise] || 0;
        if (val > maxVal) maxVal = val;
      });
      Object.values(userRecords).forEach((user) => {
        const val = user.exercises[exercise] || 0;
        const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;
        user.scores[exercise] = pct;
        if (addToTotal) user.totalScore += pct;
      });
    }
  });
}

/**
 * フリーモードの総合得点集計（純粋）。app.js: getAllUsersScoresFree の集計部。
 * totalScore = 各種目の%の合計。
 */
export function computeFreeScores(
  posts: PostInput[],
  freeExercises: FreeExerciseMap,
  usersData: Record<string, string>,
): UserRecords {
  const exerciseKeys = Object.keys(freeExercises);
  const userRecords: UserRecords = {};

  posts.forEach((post) => {
    const { userId, exerciseType, value } = post;
    if (!userRecords[userId]) {
      userRecords[userId] = {
        userName: usersData[userId] || 'Unknown',
        exercises: {},
        scores: {},
        totalScore: 0,
      };
    }
    const isBarbarian = !!(
      freeExercises[exerciseType] && freeExercises[exerciseType].barbarian
    );
    applyBest(userRecords[userId], exerciseType, value, isBarbarian);
  });

  computePercentages(userRecords, exerciseKeys, freeExercises, true);
  return userRecords;
}

export interface WeeklyScores {
  records: UserRecords;
  /** セットで採点した種目（無い週は空） */
  continuousKeys: string[];
  /** 連続種目の100%の基準 */
  base: SetBase;
}

/**
 * 週間チャレンジの総合得点集計（純粋）。app.js: getAllUsersScoresWeekly の集計部。
 * 今週の平日・アクティブ種目のみを対象。下位3採用 + ストリーク加点。
 * 「連続種目」が2つ以上ある週は、その種目を1周（セット）単位で採点する。
 */
export function computeWeeklyScores(
  posts: PostInput[],
  freeExercises: FreeExerciseMap,
  usersData: Record<string, string>,
  opts: {
    weekStart: Date;
    weekEnd: Date;
    exerciseKeys: string[]; // getActiveWeeklyKeys 済みかつ freeExercises に存在するキー
    weeklyConfig: WeeklyConfig;
  },
): UserRecords {
  return computeWeeklyScoresDetailed(posts, freeExercises, usersData, opts).records;
}

/** computeWeeklyScores に、セット採点の対象種目と基準を添えて返す。 */
export function computeWeeklyScoresDetailed(
  posts: PostInput[],
  freeExercises: FreeExerciseMap,
  usersData: Record<string, string>,
  opts: {
    weekStart: Date;
    weekEnd: Date;
    exerciseKeys: string[];
    weeklyConfig: WeeklyConfig;
  },
): WeeklyScores {
  const { weekStart, weekEnd, exerciseKeys, weeklyConfig } = opts;
  const userRecords: UserRecords = {};
  const continuousKeys = continuousKeysOf(exerciseKeys, freeExercises, weekStart);
  const setItems: SetItem[] = [];

  posts.forEach((post) => {
    if (!post.timestamp) return;
    const postDate = post.timestamp;
    if (postDate < weekStart || postDate >= weekEnd) return;
    if (!isWeekdayJST(postDate)) return;
    if (!exerciseKeys.includes(post.exerciseType)) return;

    const { userId, exerciseType, value } = post;
    if (!userRecords[userId]) {
      userRecords[userId] = {
        userName: usersData[userId] || 'Unknown',
        exercises: {},
        scores: {},
        totalScore: 0,
        postedDays: new Set<number>(),
      };
    }
    const dIdx = weekdayIndexJST(postDate);
    if (dIdx >= 0) userRecords[userId].postedDays!.add(dIdx);

    const isBarbarian = !!(
      freeExercises[exerciseType] && freeExercises[exerciseType].barbarian
    );
    applyBest(userRecords[userId], exerciseType, value, isBarbarian);
    setItems.push({
      userId,
      exerciseType,
      value,
      at: postDate.getTime(),
      setId: post.setId,
    });
  });

  const base = adoptContinuousSets(
    userRecords,
    setItems,
    exerciseKeys,
    continuousKeys,
    (k) => !!freeExercises[k]?.barbarian,
    sumAdoptedScores,
  );

  // %計算（合計は後段で下位3採用するので addToTotal=false）
  computePercentages(userRecords, exerciseKeys, freeExercises, false, base);

  const streakEnabled = !!weeklyConfig.enableStreak;
  Object.values(userRecords).forEach((user) => {
    const baseTotal = sumAdoptedScores(
      exerciseKeys.map((k) => user.scores[k] || 0),
    );
    user.streakDays = longestConsecutiveDays(user.postedDays || new Set());
    user.streakBonus = streakEnabled
      ? computeStreakBonus(user.streakDays, weeklyConfig)
      : 0;
    user.totalScore = baseTotal + user.streakBonus;
  });

  return { records: userRecords, continuousKeys, base };
}

/**
 * 記録値（exercises）だけを書き換えた週間レコードの得点を付け直す（破壊的）。
 * %換算・下位3採用は computeWeeklyScores と同じ。ストリークは投稿日数で
 * 決まり記録値に左右されないので、各レコードの streakBonus をそのまま足す。
 * シミュレーター（weekly-simulator.ts）用。
 */
export function rescoreWeeklyRecords(
  userRecords: UserRecords,
  exerciseKeys: string[],
  freeExercises: FreeExerciseMap,
  base: SetBase = {},
): void {
  Object.values(userRecords).forEach((user) => {
    user.scores = {};
  });
  computePercentages(userRecords, exerciseKeys, freeExercises, false, base);
  Object.values(userRecords).forEach((user) => {
    user.totalScore =
      sumAdoptedScores(exerciseKeys.map((k) => user.scores[k] || 0)) +
      (user.streakBonus || 0);
  });
}

/** 総合得点で降順ソートし、同点は同順位にする。app.js の表示ロジックに対応。 */
export function rankUsers(
  userRecords: UserRecords,
): Array<{ userId: string; rec: UserRecord; rank: number }> {
  const sorted = Object.entries(userRecords).sort(
    (a, b) => b[1].totalScore - a[1].totalScore,
  );
  const out: Array<{ userId: string; rec: UserRecord; rank: number }> = [];
  let currentRank = 1;
  let previousScore: number | null = null;
  sorted.forEach(([userId, rec], index) => {
    if (previousScore !== null && rec.totalScore !== previousScore) {
      currentRank = index + 1;
    }
    previousScore = rec.totalScore;
    out.push({ userId, rec, rank: currentRank });
  });
  return out;
}
