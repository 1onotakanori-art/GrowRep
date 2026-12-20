// =====================================================================
// 年間の振り返り — Firestore の読み込み
//
// year_summaries/<year>
// {
//   year, exportDate, periodLabel,
//   members: YearMember[],   // analytics/year-summary.js の members（投稿のある人だけ）
//   publishedAt,             // serverTimestamp()
// }
// 書き込みは analytics/publish-year.js（admin SDK）のみ。
// =====================================================================
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import { sortYearsDesc, toYearSummary, type YearSummary } from './year-summary';

const COL = 'year_summaries';

/** 配信済みの年（新しい順） */
export async function listYearSummaryYears(): Promise<number[]> {
  const snap = await getDocs(collection(db, COL));
  return sortYearsDesc(snap.docs.map((d) => Number(d.id)).filter((y) => Number.isFinite(y)));
}

export async function loadYearSummary(year: number): Promise<YearSummary | null> {
  const snap = await getDoc(doc(db, COL, String(year)));
  return snap.exists() ? toYearSummary(snap.id, snap.data()) : null;
}

/** ホームのリンクを出すかどうか（その年の振り返りが配信済みか） */
export async function hasYearSummary(year: number): Promise<boolean> {
  try {
    return (await getDoc(doc(db, COL, String(year)))).exists();
  } catch {
    return false;
  }
}
