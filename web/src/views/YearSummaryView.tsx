import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { EmptyState, Skeleton, ViewHeader } from '../components/ui';
import { listYearSummaryYears, loadYearSummary } from '../lib/year-summary-engine';
import { defaultMemberUid, type YearSummary } from '../lib/year-summary';
import { renderYearCardSvg } from '../lib/year-card-svg';
import styles from './YearSummaryView.module.css';

/**
 * 年間の振り返り（1人1枚カード）。年とメンバーを切り替えて、みんなのカードを見られる。
 * 最初は自分のカード。データは analytics/publish-year.js が year_summaries へ配信する。
 */
export default function YearSummaryView({
  onBack,
  initialYear,
}: {
  onBack: () => void;
  initialYear?: number;
}) {
  const { user } = useAuth();
  // カードもアプリのライト／ダーク（端末の設定に合わせる場合を含む）に合わせる
  const { resolved: theme } = useTheme();
  const [years, setYears] = useState<number[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [summary, setSummary] = useState<YearSummary | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    listYearSummaryYears()
      .then((ys) => {
        if (!alive) return;
        setYears(ys);
        if (ys.length > 0) setYear(initialYear && ys.includes(initialYear) ? initialYear : ys[0]);
      })
      .catch((e) => {
        if (!alive) return;
        console.error('[year] 年の一覧の読み込みに失敗:', e);
        setYears([]);
        setError('振り返りの読み込みに失敗しました');
      });
    return () => {
      alive = false;
    };
  }, [initialYear]);

  useEffect(() => {
    if (year === null) return;
    let alive = true;
    setLoading(true);
    setError('');
    loadYearSummary(year)
      .then((s) => {
        if (!alive) return;
        setSummary(s);
        if (!s) {
          setError('この年の振り返りは見つかりませんでした。');
          return;
        }
        // 年を切り替えても、同じ人がいればその人のまま。いなければ自分（いなければ先頭）
        setUid((cur) => (cur && s.members.some((m) => m.uid === cur) ? cur : defaultMemberUid(s.members, user?.uid)));
      })
      .catch((e) => {
        if (!alive) return;
        console.error('[year] 読み込みに失敗:', e);
        setSummary(null);
        setError(`読み込みに失敗しました: ${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [year, user?.uid]);

  const member = summary?.members.find((m) => m.uid === uid) ?? null;
  const svg = useMemo(
    () => (member && summary ? renderYearCardSvg(member, summary.periodLabel, theme) : ''),
    [member, summary, theme],
  );

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-calendar-check"
        title="年間の振り返り"
        action={
          <button className={styles.back} onClick={onBack}>
            <i className="fa-solid fa-arrow-left" /> 戻る
          </button>
        }
      />

      {years && years.length > 0 && (
        <div className={styles.selectors}>
          <select
            className={styles.sel}
            value={year ?? ''}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="表示する年"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}年
              </option>
            ))}
          </select>
          {summary && (
            <select
              className={styles.sel}
              value={uid ?? ''}
              onChange={(e) => setUid(e.target.value)}
              aria-label="表示するメンバー"
            >
              {summary.members.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.userName}
                  {m.uid === user?.uid ? '（自分）' : ''}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {years === null || loading ? (
        <Skeleton count={4} />
      ) : error ? (
        <EmptyState icon="fa-triangle-exclamation" message={error} />
      ) : years.length === 0 ? (
        <EmptyState icon="fa-calendar-check" message="まだ振り返りが配信されていません。" />
      ) : member ? (
        // SVG はアプリ内で組み立てた文字列（名前などの文字は esc 済み）
        <div className={styles.card} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <EmptyState icon="fa-user" message="この年の記録がありません。" />
      )}
    </div>
  );
}
