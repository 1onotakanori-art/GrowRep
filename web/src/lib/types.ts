// 共有ドメイン型（既存 Firestore データモデルに準拠）
import type { Timestamp } from 'firebase/firestore';

export type Mode = 'free' | 'weekly' | 'raid' | 'dropset';

export interface UserData {
  userName?: string;
  email?: string;
  isGuest?: boolean;
  /** 最後にアプリを開いた JST の暦日（YYYY-MM-DD）。デイリーミッションの表示対象判定に使う */
  lastActiveDateKey?: string;
  // 作成者評価（種目作成者の平均評価）関連
  creatorRatingSum?: number;
  creatorRatingCount?: number;
  creatorAvgRating?: number;
  /** お気に入りのフリー種目 key（追加順）。種目・投稿・成長記録で先頭に並ぶ */
  favoriteExercises?: string[];
  /** 年末年始レイドのログインボーナスを受け取った日（JST 日付キー） */
  freeRaidLogins?: string[];
}

export interface Comment {
  userId: string;
  userName?: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface Post {
  id: string;
  userId: string;
  userEmail?: string;
  exerciseType: string;
  value: number; // 回数 / 秒数 / セット数
  likes?: string[];
  comments?: Comment[];
  timestamp?: Timestamp | null; // serverTimestamp（既存 posts_free の実フィールド名）
  /** 連続種目をまとめて投稿したときの1周のID。同じ周の投稿で共通 */
  setId?: string;
  /** その周の種目数（全部でいくつの連続種目だったか） */
  setSize?: number;
}

export interface FreeExercise {
  name: string;
  rule: string;
  icon: string; // 'fa-dumbbell' など
  tags: string[];
  barbarian?: boolean; // タイムアタック（短いほど高得点）
  excludeFromWeekly?: boolean;
  excludeFromDaily?: boolean; // デイリーミッションの選出から除外
  createdBy?: string; // 作成者 uid
  /** 作成時点の作成者名（表示は lib/exercise-creator で最新の名前を優先） */
  createdByName?: string;
}

export type FreeExerciseMap = Record<string, FreeExercise>;

export interface DropsetExercise {
  name: string;
  rule: string;
  icon: string; // 'fa-dumbbell' など
  tags: string[];
  /** 初挑戦時に提案される重量(kg) */
  startWeight: number;
  /** クリア時に加算される刻み幅(kg) */
  step: number;
  createdBy?: string; // 作成者 uid
}

export type DropsetExerciseMap = Record<string, DropsetExercise>;

/**
 * ドロップセットの挑戦記録（posts_dropset）。
 * 既存の集計はすべて `value: number` を前提に動くため、value は意図的に持たない。
 */
export interface DropsetPost {
  id: string;
  userId: string;
  userEmail?: string;
  exerciseType: string;
  /** 挑戦した重量(kg) */
  weight: number;
  /** 実際にできた回数（セット順） */
  reps: number[];
  /** 判定時の目標回数。将来 10-8-6 を変えても過去記録が壊れないよう保存する */
  target: number[];
  /** reps[i] >= target[i] を全て満たすか */
  cleared: boolean;
  likes?: string[];
  comments?: Comment[];
  timestamp?: Timestamp | null;
}

export interface WeeklyChallenge {
  weekStart: Date;
  weekEnd: Date;
  exercises: string[];
  selectionHistory: Record<string, number>;
  creatorSelectionHistory: Record<string, number>;
  isManualOverride?: boolean;
  overrideLabel?: string | null;
  /** 夏休みなどで種目を選出せず休止している週か（raid-mode.ts の休止週）。 */
  paused?: boolean;
  pauseLabel?: string | null;
}

export interface WeeklyConfig {
  weightExponent: number;
  fairnessMode: 'two_stage' | 'legacy';
  normalCount: number;
  barbarianCount: number;
  exerciseCount: number;
  enableStreak: boolean;
  streakBonusPerDay: number;
  streakBonusCap: number;
  enablePrediction: boolean;
}

export interface UserScore {
  userId: string;
  userName: string;
  totalScore: number;
  exerciseScores: Record<string, number>;
}

export interface ExerciseRatingSummary {
  avgRating: number;
  ratingCount: number;
  ratingSum: number;
}
