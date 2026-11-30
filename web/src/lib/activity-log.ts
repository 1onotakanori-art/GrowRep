// =====================================================================
// 成長ログ（草表示・連続投稿など）の集計（純粋関数）
// 投稿の時刻を JST の暦日にまとめ、日ごとの投稿数・連続日数・種目数を出す。
// Firestore からの読み込みは activity-log-engine.ts 側にある。
// =====================================================================
import { getDailyDateKeyJST } from './daily-mission';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 集計に使う投稿1件分。kind はフリー系（posts_free）かドロップセットか。 */
export interface ActivityEntry {
  /** 投稿時刻（ms） */
  t: number;
  exerciseType: string;
  kind: 'free' | 'dropset';
}

export interface ActivityStats {
  /** 今日まで（今日が未投稿なら昨日まで）続いている連続投稿日数 */
  currentStreak: number;
  /** これまでの最長連続投稿日数 */
  longestStreak: number;
  /** 総投稿数 */
  totalPosts: number;
  /** 投稿した日数 */
  activeDays: number;
  /** 投稿したことのある種目の数（フリーとドロップセットは別の種目として数える） */
  exerciseCount: number;
}

export interface HeatCell {
  /** JST の暦日（YYYY-MM-DD） */
  dateKey: string;
  count: number;
  /** 色の濃さ 0（投稿なし）〜 4（いちばん濃い） */
  level: 0 | 1 | 2 | 3 | 4;
  /** 今日より後の日（描画しない） */
  future: boolean;
}

export interface HeatColumn {
  /** 月〜日の 7 マス */
  cells: HeatCell[];
  /** この週から月が変わるとき、その月（1〜12）。ラベルを出さない週は null */
  monthLabel: number | null;
}

/** YYYY-MM-DD を、その暦日の UTC 0 時の ms に（日付の足し引き用）。 */
function keyToDayMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function dayMsToKey(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 日付キーを n 日ずらす。 */
export function shiftDateKey(key: string, days: number): string {
  return dayMsToKey(keyToDayMs(key) + days * DAY_MS);
}

/** JST の暦日ごとの投稿数。 */
export function countByDay(entries: readonly ActivityEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (!(e.t > 0)) continue;
    const key = getDailyDateKeyJST(new Date(e.t));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/** 連続投稿・投稿数・種目数をまとめて出す。 */
export function computeActivityStats(
  entries: readonly ActivityEntry[],
  now: Date = new Date(),
): ActivityStats {
  const valid = entries.filter((e) => e.t > 0);
  const counts = countByDay(valid);
  const days = [...counts.keys()].map(keyToDayMs).sort((a, b) => a - b);

  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] - days[i - 1] === DAY_MS ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  // 今日まだ投稿していなくても、昨日まで続いていれば連続は途切れていない扱い
  const today = getDailyDateKeyJST(now);
  let cursor = counts.has(today) ? today : shiftDateKey(today, -1);
  let current = 0;
  while (counts.has(cursor)) {
    current++;
    cursor = shiftDateKey(cursor, -1);
  }

  const exercises = new Set(valid.map((e) => `${e.kind}:${e.exerciseType}`));

  return {
    currentStreak: current,
    longestStreak: longest,
    totalPosts: valid.length,
    activeDays: counts.size,
    exerciseCount: exercises.size,
  };
}

/**
 * 投稿数を 0〜4 の濃さに。表示期間の最大値に対する割合で段階を決める。
 * 最大が小さいときに 1 件でいきなり最濃にならないよう、分母は最低 4。
 */
export function levelOf(count: number, max: number): HeatCell['level'] {
  if (count <= 0) return 0;
  const denom = Math.max(max, 4);
  return Math.min(4, Math.max(1, Math.ceil((count / denom) * 4))) as HeatCell['level'];
}

/**
 * 草表示のマス目を作る。列＝週（月曜始まり）、行＝曜日（月〜日）。
 * 最後の列が今日を含む週で、そこから weeks 週ぶん遡る。
 */
export function buildHeatmap(
  counts: ReadonlyMap<string, number>,
  now: Date = new Date(),
  weeks = 53,
): HeatColumn[] {
  const todayKey = getDailyDateKeyJST(now);
  const todayMs = keyToDayMs(todayKey);
  // getUTCDay: 日=0 … 土=6 → 月曜からの日数に直す
  const sinceMonday = (new Date(todayMs).getUTCDay() + 6) % 7;
  const lastMonday = todayMs - sinceMonday * DAY_MS;
  const firstMonday = lastMonday - (weeks - 1) * 7 * DAY_MS;

  let max = 0;
  for (let ms = firstMonday; ms <= todayMs; ms += DAY_MS) {
    max = Math.max(max, counts.get(dayMsToKey(ms)) || 0);
  }

  const columns: HeatColumn[] = [];
  let prevMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const monday = firstMonday + w * 7 * DAY_MS;
    const cells: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const ms = monday + d * DAY_MS;
      const dateKey = dayMsToKey(ms);
      const future = ms > todayMs;
      const count = future ? 0 : counts.get(dateKey) || 0;
      cells.push({ dateKey, count, level: levelOf(count, max), future });
    }
    const month = new Date(monday).getUTCMonth() + 1;
    columns.push({ cells, monthLabel: month !== prevMonth ? month : null });
    prevMonth = month;
  }

  // 先頭の列は途中の月から始まることが多い。次のラベルと近すぎると重なるので消す。
  const next = columns.findIndex((c, i) => i > 0 && c.monthLabel !== null);
  if (columns.length > 0 && next !== -1 && next < 3) columns[0].monthLabel = null;

  return columns;
}
