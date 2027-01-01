import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useMode } from '../context/ModeContext';
import { useScores } from '../hooks/useScores';
import { useWeeklyReportUnseen } from '../hooks/useWeeklyReportUnseen';
import { hasYearSummary } from '../lib/year-summary-engine';
import { YEAR_SUMMARY_FEATURED_YEAR } from '../lib/year-summary';
import { rankUsers } from '../lib/scoring';
import { activeWeeklyKeysOf } from '../lib/time-jst';
import { formatDailyCount, guessExerciseUnit } from '../lib/daily-mission';
import {
  RAID_MODE_LABEL,
  RAID_TITLE,
  RAID_TOTAL_DAYS,
  WEEKLY_PAUSE_NOTE,
  WEEKLY_PAUSE_RESUME_NOTE,
} from '../lib/raid-mode';
import {
  FREE_RAID_LABEL,
  FREE_RAID_START_HOUR,
  bossName,
  formatPoints,
  raidResultLabel,
  freeRaidEndAt,
} from '../lib/free-raid';
import { isRecapOnHome } from '../lib/raid-recap';
import RecapEntry from '../features/raid/RecapEntry';
import type { NavKey } from '../shell/BottomNav';
import { Skeleton } from '../components/ui';
import styles from './HomeView.module.css';

export default function HomeView({
  onNavigate,
}: {
  onNavigate: (k: NavKey) => void;
}) {
  const { user, userData, isGuest } = useAuth();
  const { mode } = useMode();
  const { freeExercises, weeklyChallenge, dailyMission } = useData();
  const { records, loading } = useScores();
  const weeklyUnseen = useWeeklyReportUnseen();
  // 年間の振り返りが配信されていればリンクを出す
  const [yearReady, setYearReady] = useState(false);
  useEffect(() => {
    let alive = true;
    hasYearSummary(YEAR_SUMMARY_FEATURED_YEAR).then((ok) => alive && setYearReady(ok));
    return () => {
      alive = false;
    };
  }, []);

  // 年末年始レイドの間のレイドモード。投稿・ランキングのタブが無いので、ボタンも替える
  const raidTabs = mode === 'raid' && !!dailyMission?.freeRaid;

  const name = userData?.userName || (isGuest ? 'ゲスト' : 'ユーザー');

  const { myRank, myScore, myStreak, total } = useMemo(() => {
    const ranked = rankUsers(records);
    const mine = ranked.find((r) => r.userId === user?.uid);
    return {
      myRank: mine?.rank ?? null,
      myScore: mine?.rec.totalScore ?? 0,
      myStreak: mine?.rec.streakDays ?? 0,
      total: ranked.length,
    };
  }, [records, user]);

  const activeKeys = activeWeeklyKeysOf(weeklyChallenge);
  const lockedCount = weeklyChallenge
    ? weeklyChallenge.exercises.length - activeKeys.length
    : 0;

  return (
    <div className="fade-in">
      <div className={styles.hero}>
        <div>
          <p className={styles.hi}>こんにちは、</p>
          <h1 className={styles.name}>{name} さん</h1>
        </div>
        <span className={styles.modeBadge}>
          {mode === 'weekly' ? '週間チャレンジ' : raidTabs ? 'レイド' : 'フリーモード'}
        </span>
      </div>

      {weeklyUnseen && (
        <button
          className={styles.weeklyBanner}
          onClick={() => onNavigate('report')}
        >
          <i className="fa-solid fa-newspaper" />
          <span className={styles.weeklyBannerText}>
            <strong>今週のウィークリーが届きました</strong>
            <span>先週の結果・週報・ユーザー別カルテ</span>
          </span>
          <span className={styles.weeklyBannerNew}>NEW</span>
          <i className="fa-solid fa-chevron-right" />
        </button>
      )}

      {/* 開催中は、画面が読み終えた記録を使う（読む前に押して、もう一度読むことがないように） */}
      {isRecapOnHome(Date.now()) && (dailyMission?.freeRaid || Date.now() >= freeRaidEndAt()) && (
        <RecapEntry state={dailyMission?.freeRaid ?? null} />
      )}

      {yearReady && (
        <button className={styles.yearLink} onClick={() => onNavigate('year')}>
          <i className="fa-solid fa-calendar-check" />
          <span className={styles.weeklyBannerText}>
            <strong>{YEAR_SUMMARY_FEATURED_YEAR}年の振り返り</strong>
            <span>投稿・得意な部位・自己ベスト更新を1枚のカードに</span>
          </span>
          <i className="fa-solid fa-chevron-right" />
        </button>
      )}

      {loading ? (
        <Skeleton count={2} />
      ) : (
        <>
          <div className={styles.statGrid}>
            <div className={`${styles.stat} ${styles.statRank}`}>
              <span className={styles.statLabel}>
                <i className="fa-solid fa-ranking-star" /> 順位
              </span>
              <span className={styles.statValue}>
                {myRank ? (
                  <>
                    {myRank}
                    <span className={styles.statUnit}>/ {total}位</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>
                <i className="fa-solid fa-bolt" /> 総合得点
              </span>
              <span className={styles.statValue}>
                {myScore.toFixed(1)}
                <span className={styles.statUnit}>%</span>
              </span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>
                <i className="fa-solid fa-fire" /> ストリーク
              </span>
              <span className={styles.statValue}>
                {myStreak}
                <span className={styles.statUnit}>日</span>
              </span>
            </div>
          </div>

          {dailyMission?.maintenance && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-screwdriver-wrench" /> メンテナンス中
                </span>
                <button
                  className={styles.link}
                  onClick={() => onNavigate('daily')}
                >
                  詳細 <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
              <p className={styles.noticeText}>
                本日のデイリーミッションはお休みです。明日 0:00 から
                {RAID_MODE_LABEL}「{RAID_TITLE}」がはじまります。
              </p>
            </div>
          )}

          {dailyMission?.raid && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-dragon" /> {RAID_TITLE} Day{' '}
                  {dailyMission.raid.day}/{RAID_TOTAL_DAYS}
                  {dailyMission.raid.block &&
                    `（${dailyMission.raid.block.dayCount}日通算 ${dailyMission.raid.block.dayIndex}日目）`}
                </span>
                <button
                  className={styles.link}
                  onClick={() => onNavigate('daily')}
                >
                  参戦 <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
              <div className={styles.chips}>
                <span className={styles.exChip}>
                  <i
                    className={`fa-solid ${freeExercises[dailyMission.exerciseKey]?.icon || 'fa-dumbbell'}`}
                  />
                  {freeExercises[dailyMission.exerciseKey]?.name ||
                    dailyMission.exerciseKey}
                  <strong>
                    {formatDailyCount(dailyMission.raid.totalValue)}/
                    {formatDailyCount(dailyMission.raid.goal)}
                    {guessExerciseUnit(
                      freeExercises[dailyMission.exerciseKey]?.name || '',
                    )}
                  </strong>
                </span>
                <span
                  className={
                    dailyMission.raid.cleared ? styles.doneChip : styles.todoChip
                  }
                >
                  <i
                    className={`fa-solid ${dailyMission.raid.cleared ? 'fa-circle-check' : 'fa-fire'}`}
                  />
                  {dailyMission.raid.cleared
                    ? '討伐完了'
                    : `${dailyMission.raid.percent}%`}
                </span>
              </div>
            </div>
          )}

          {dailyMission?.freeRaid && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-dragon" /> {FREE_RAID_LABEL}
                  {dailyMission.freeRaid.day > 0 &&
                    ` Day ${dailyMission.freeRaid.day}/${dailyMission.freeRaid.dayCount}`}
                </span>
                <button
                  className={styles.link}
                  onClick={() => onNavigate('daily')}
                >
                  参戦 <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
              <div className={styles.chips}>
                <span className={styles.exChip}>
                  <i className="fa-solid fa-heart-pulse" />
                  {bossName(dailyMission.freeRaid.round)}
                  <strong>
                    残り{formatPoints(Math.ceil(dailyMission.freeRaid.remaining))}/
                    {formatPoints(dailyMission.freeRaid.goal)}pt
                  </strong>
                </span>
                <span
                  className={
                    dailyMission.freeRaid.cleared ? styles.doneChip : styles.todoChip
                  }
                >
                  <i
                    className={`fa-solid ${dailyMission.freeRaid.cleared ? 'fa-circle-check' : 'fa-fire'}`}
                  />
                  {dailyMission.freeRaid.cleared
                    ? raidResultLabel(dailyMission.freeRaid)
                    : dailyMission.freeRaid.waiting
                      ? `朝${FREE_RAID_START_HOUR}:00に開始`
                      : `弱点 ${dailyMission.freeRaid.today.weak.label}`}
                </span>
              </div>
            </div>
          )}

          {dailyMission &&
            !dailyMission.maintenance &&
            !dailyMission.raid &&
            !dailyMission.freeRaid && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-bullseye" /> 今日のミッション
                </span>
                <button
                  className={styles.link}
                  onClick={() => onNavigate('daily')}
                >
                  挑戦 <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
              <div className={styles.chips}>
                <span className={styles.exChip}>
                  <i
                    className={`fa-solid ${freeExercises[dailyMission.exerciseKey]?.icon || 'fa-dumbbell'}`}
                  />
                  {freeExercises[dailyMission.exerciseKey]?.name ||
                    dailyMission.exerciseKey}
                  <strong>
                    {dailyMission.target}
                    {guessExerciseUnit(
                      freeExercises[dailyMission.exerciseKey]?.name || '',
                    )}
                  </strong>
                </span>
                <span
                  className={
                    dailyMission.cleared ? styles.doneChip : styles.todoChip
                  }
                >
                  <i
                    className={`fa-solid ${dailyMission.cleared ? 'fa-circle-check' : 'fa-hourglass-half'}`}
                  />
                  {dailyMission.cleared ? 'クリア' : '未クリア'}
                </span>
              </div>
            </div>
          )}

          {mode === 'weekly' && weeklyChallenge?.paused && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-umbrella-beach" /> 今週のチャレンジ
                </span>
              </div>
              <p className={styles.noticeText}>
                {WEEKLY_PAUSE_NOTE}
                {WEEKLY_PAUSE_RESUME_NOTE}
              </p>
            </div>
          )}

          {mode === 'weekly' && weeklyChallenge && !weeklyChallenge.paused && (
            <div className={styles.card}>
              <div className={styles.cardHead}>
                <span>
                  <i className="fa-solid fa-trophy" /> 今週のチャレンジ
                </span>
                <button
                  className={styles.link}
                  onClick={() => onNavigate('center')}
                >
                  詳細 <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
              <div className={styles.chips}>
                {activeKeys.map((k) => (
                  <span key={k} className={styles.exChip}>
                    <i
                      className={`fa-solid ${freeExercises[k]?.icon || 'fa-dumbbell'}`}
                    />
                    {freeExercises[k]?.name || k}
                  </span>
                ))}
                {lockedCount > 0 && (
                  <span className={styles.lockChip}>
                    <i className="fa-solid fa-lock" /> ？？？ ×{lockedCount}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className={styles.actions}>
            <button
              className={styles.actionPrimary}
              onClick={() => onNavigate(raidTabs ? 'daily' : 'post')}
            >
              <i className={`fa-solid ${raidTabs ? 'fa-hand-fist' : 'fa-pen-to-square'}`} />
              {raidTabs ? 'ボスを攻撃' : '記録を投稿'}
            </button>
            <button
              className={styles.actionSecondary}
              onClick={() => onNavigate(raidTabs ? 'center' : 'ranking')}
            >
              <i className={`fa-solid ${raidTabs ? 'fa-scroll' : 'fa-ranking-star'}`} />
              {raidTabs ? '戦闘記録' : 'ランキング'}
            </button>
          </div>
          {raidTabs && (
            <p className={styles.modeHint}>
              タイマーやいつもの投稿は、上の「フリー」に切り替えると使えます。
            </p>
          )}
        </>
      )}
    </div>
  );
}
