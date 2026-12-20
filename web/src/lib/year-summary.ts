// =====================================================================
// 年間の振り返り（1人1枚カード）— 型と純粋ロジック
//
// コレクション: year_summaries/<year>（例: 2026）
// analytics/year-summary.js で集計し、analytics/publish-year.js が
// ローカルPCのサービスアカウントで書き込む「公式発表」。
// クライアントは読み取り専用（firestore.rules で write: false）。
// データの形は analytics/year-summary.js が正。
// =====================================================================

export interface YearRadarAxis {
  id: string;
  label: string;
  /** 偏差値（自分の部位の平均が 50）。比べられない部位は null */
  score: number | null;
  /** 偏差値にする前の、メンバー内の位置（0〜100）の平均 */
  raw: number | null;
  exercises: number;
}

export interface YearPersonalBest {
  name: string;
  unit: string;
  count: number;
  from: number;
  to: number;
}

export interface YearMember {
  uid: string;
  userName: string;
  year: number;
  firstPostDate: string | null;
  activity: {
    posts: number;
    postsRank: number | null;
    activeDays: number;
    activeDaysRank: number | null;
    longestStreak: number;
    longestStreakRank: number | null;
    monthly: number[];
    peakMonth: number | null;
  };
  exercises: {
    kinds: number;
    top: { name: string; unit: string; posts: number; total: number; best: number } | null;
    personalBests: { total: number; rank: number | null; top: YearPersonalBest[] };
  };
  radar: YearRadarAxis[];
  weekly: {
    monthlyChamps: number;
    monthsDecided: number;
    champWeeks: number;
    confirmedWeeks: number;
  };
  daily: { clearDays: number };
  social: { exercisesCreated: number };
  title?: string | null;
  message?: string | null;
}

export interface YearSummary {
  year: number;
  exportDate: string;
  /** 集計の対象期間の表示（例: 2026.1.24 – 12.31） */
  periodLabel: string;
  members: YearMember[];
}

/** 振り返りリンクをホームに出す年（この年の振り返りが配信されていれば出す） */
export const YEAR_SUMMARY_FEATURED_YEAR = 2026;

/** Firestore のドキュメントを YearSummary にそろえる。壊れていれば null */
export function toYearSummary(id: string, data: Record<string, unknown> | undefined): YearSummary | null {
  if (!data || !Array.isArray(data.members)) return null;
  const year = Number(data.year ?? id);
  if (!Number.isFinite(year)) return null;
  return {
    year,
    exportDate: typeof data.exportDate === 'string' ? data.exportDate : '',
    periodLabel: typeof data.periodLabel === 'string' ? data.periodLabel : `${year}`,
    members: data.members as YearMember[],
  };
}

/** 最初に開くメンバー：自分がいれば自分、いなければ投稿の多い先頭 */
export function defaultMemberUid(members: YearMember[], myUid: string | null | undefined): string | null {
  if (myUid && members.some((m) => m.uid === myUid)) return myUid;
  return members[0]?.uid ?? null;
}

/** 年のセレクタ用：新しい年から */
export function sortYearsDesc(years: number[]): number[] {
  return [...new Set(years)].sort((a, b) => b - a);
}
