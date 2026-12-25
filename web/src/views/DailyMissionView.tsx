import ExerciseTagsRow from '../components/ExerciseTagsRow';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { submitPosts } from '../lib/posts';
import { RAID_SET_SPLITS, suggestSetSplits, sumSetValues } from '../lib/multi-set';
import {
  buildDailyTeamProgress,
  dailyContributionRatio,
  dailyZoneRepsRange,
  formatDailyZoneShare,
  DAILY_ZONE_COUNT,
  formatDailyCount,
  formatDailyDateLabel,
  formatDailyProbability,
  getDailyBoundariesJST,
  guessExerciseUnit,
} from '../lib/daily-mission';
import {
  RAID_END_DATE_KEY,
  RAID_INPUT_GATE_NOTE,
  RAID_MODE_LABEL,
  RAID_START_DATE_KEY,
  RAID_TITLE,
  RAID_TOTAL_DAYS,
  getRaidInputOpenAt,
  isRaidInputGatedDay,
  isRaidInputOpen,
  raidContributionRatio,
} from '../lib/raid-mode';
import DistributionChart from '../features/daily/DistributionChart';
import MultiSetInput from '../features/daily/MultiSetInput';
import FreeRaidPanel from '../features/raid/FreeRaidPanel';
import { EmptyState, Skeleton, ViewHeader } from '../components/ui';
import styles from './DailyMissionView.module.css';

/** 残り時間を「X時間YY分ZZ秒」で刻む。target が null なら止める。 */
function useCountdown(target: number | null): string {
  const [, tick] = useState(0);
  useEffect(() => {
    if (target == null) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [target]);
  if (target == null) return '';
  const diff = Math.max(0, target - Date.now());
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return `${h}時間${String(m).padStart(2, '0')}分${String(s).padStart(2, '0')}秒`;
}

export default function DailyMissionView() {
  const { user } = useAuth();
  const { freeExercises, dailyMission, dailyLoading, reloadDailyMission } =
    useData();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  // 早期 return より前に置く（フックの呼び出し順を固定するため）
  const participants = dailyMission?.participants;
  const team = useMemo(
    () =>
      participants && participants.length > 0
        ? buildDailyTeamProgress(participants)
        : null,
    [participants],
  );
  const raidStartMs = useMemo(
    () => getDailyBoundariesJST(RAID_START_DATE_KEY).start.getTime(),
    [],
  );
  const countdown = useCountdown(dailyMission?.maintenance ? raidStartMs : null);

  // レイドは 0:00 に種目発表、入力開始は 7:00。解禁までは投稿フォームを出さない。
  const raidDateKey = dailyMission?.raid ? dailyMission.dateKey : null;
  const inputOpen = raidDateKey ? isRaidInputOpen(raidDateKey) : true;
  const openAtMs = useMemo(
    () => (raidDateKey ? getRaidInputOpenAt(raidDateKey).getTime() : null),
    [raidDateKey],
  );
  const openCountdown = useCountdown(inputOpen ? null : openAtMs);
  // 7:00 を過ぎたらフォームに差し替える（リロード不要）
  useEffect(() => {
    if (inputOpen || openAtMs == null) return;
    const wait = Math.max(0, openAtMs - Date.now()) + 500;
    const id = window.setTimeout(() => reloadDailyMission(), wait);
    return () => window.clearTimeout(id);
  }, [inputOpen, openAtMs, reloadDailyMission]);

  const exerciseKey = dailyMission?.exerciseKey || '';
  const ex = freeExercises[exerciseKey];
  const unit = guessExerciseUnit(ex?.name || '');
  const raid = dailyMission?.raid || null;

  /**
   * 記録を投稿して状態を取り直す。セットごとに1件ずつ投稿する。
   * 通知の文面だけレイドと通常で変える。投稿できたら true（入力欄を空に戻す）。
   */
  async function handleSubmit(values: number[]): Promise<boolean> {
    if (!user || !dailyMission || !exerciseKey) return false;
    // 画面を開いたまま日付をまたいだ場合などに備え、送信時にも解禁を確認する
    if (raidDateKey && !isRaidInputOpen(raidDateKey)) {
      toast('レイドの入力は7:00からです', 'error');
      await reloadDailyMission();
      return false;
    }
    if (values.length === 0) {
      toast(`${unit}数を入力してください`, 'error');
      return false;
    }
    const num = sumSetValues(values);
    const sets = values.length > 1 ? `${values.length}セット・` : '';
    setBusy(true);
    try {
      await submitPosts(user, exerciseKey, values);
      if (raid) {
        // 投稿ぶんは確実に増えるので、みんなの合計に足して手元で判定できる
        const nextTotal = raid.totalValue + num;
        toast(
          nextTotal >= raid.goal && !raid.cleared
            ? 'レイド討伐完了！ おつかれさま 🎉'
            : nextTotal >= raid.goal
              ? `${sets}記録しました（みんなの合計 ${formatDailyCount(nextTotal)}${unit}）`
              : `${sets}記録しました（みんなであと ${formatDailyCount(raid.goal - nextTotal)}${unit}）`,
          nextTotal >= raid.goal ? 'success' : 'info',
        );
      } else {
        const { totalValue, target, cleared } = dailyMission;
        // 合計での達成判定。投稿ぶんだけ確実に増えるので手元で足して判定できる
        const nextTotal = totalValue + num;
        const nowCleared = nextTotal >= target;
        toast(
          nowCleared && !cleared
            ? 'ミッション達成！おつかれさま 🎉'
            : nowCleared
              ? `${sets}記録しました（合計 ${nextTotal}${unit}）`
              : `${sets}記録しました（合計 ${nextTotal}${unit} / あと ${target - nextTotal}${unit}）`,
          nowCleared ? 'success' : 'info',
        );
      }
      await reloadDailyMission();
      return true;
    } catch {
      toast('投稿に失敗しました', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** 入力解禁前のロック表示（7:00までのカウントダウンと、そうしている理由）。 */
  function renderLockedPostCard() {
    return (
      <div className={styles.postCard}>
        <h3 className={styles.postTitle}>
          <i className="fa-solid fa-lock" /> 入力開始まで
        </h3>
        <div className={styles.maintCountdownBox}>
          <span className={styles.maintCountdownLabel}>
            <i className="fa-solid fa-clock" /> 7:00 まで
          </span>
          <span className={styles.maintCountdown}>
            {openCountdown || 'まもなく'}
          </span>
        </div>
        <p className={styles.note}>{RAID_INPUT_GATE_NOTE}</p>
      </div>
    );
  }

  /** 記録の投稿フォーム（通常・レイド共通）。複数セットをまとめて入れられる。 */
  function renderPostCard(note: string) {
    if (!dailyMission) return null;
    if (raid) {
      return (
        <MultiSetInput
          unit={unit}
          splits={RAID_SET_SPLITS}
          baseTotal={raid.totalValue}
          goal={raid.goal}
          goalLabel="討伐"
          busy={busy}
          note={note}
          onSubmit={handleSubmit}
        />
      );
    }
    const { totalValue, target } = dailyMission;
    return (
      <MultiSetInput
        unit={unit}
        splits={suggestSetSplits(target - totalValue)}
        baseTotal={totalValue}
        goal={target}
        goalLabel="目標"
        busy={busy}
        note={note}
        onSubmit={handleSubmit}
      />
    );
  }

  if (dailyLoading) {
    return (
      <div className="fade-in">
        <ViewHeader icon="fa-bullseye" title="デイリーミッション" />
        <Skeleton count={2} />
      </div>
    );
  }

  if (!dailyMission) {
    return (
      <div className="fade-in">
        <ViewHeader icon="fa-bullseye" title="デイリーミッション" />
        <EmptyState
          icon="fa-dumbbell"
          message="対象になる種目がまだありません。「種目」タブから追加できます"
        />
      </div>
    );
  }

  if (dailyMission.freeRaid) {
    return <FreeRaidPanel state={dailyMission.freeRaid} />;
  }

  // ---------------------------------------------------------------
  // レイド開始前のメンテナンス表示
  // ---------------------------------------------------------------
  if (dailyMission.maintenance) {
    return (
      <div className="fade-in">
        <ViewHeader
          icon="fa-bullseye"
          title="デイリーミッション"
          action={
            <span className={styles.date}>
              {formatDailyDateLabel(dailyMission.dateKey)}
            </span>
          }
        />
        <div className={`${styles.card} ${styles.maintCard}`}>
          <div className={`${styles.badge} ${styles.maintBadge}`}>
            <i className="fa-solid fa-screwdriver-wrench" /> メンテナンス中
          </div>
          <p className={styles.maintLead}>
            本日のデイリーミッションはお休みです。
            <br />
            明日 0:00 から{RAID_MODE_LABEL}がはじまります。
          </p>
          <div className={styles.maintCountdownBox}>
            <span className={styles.maintCountdownLabel}>
              <i className="fa-solid fa-dragon" /> {RAID_TITLE} まで
            </span>
            <span className={styles.maintCountdown}>
              {countdown || 'まもなく'}
            </span>
          </div>
          <ul className={styles.maintList}>
            <li>
              <i className="fa-solid fa-people-group" />
              毎日ひとつの種目をピックアップ。
              <strong>その日にやった全員ぶんの回数を合計</strong>
              して目標に挑みます。
            </li>
            <li>
              <i className="fa-solid fa-dumbbell" />
              1日目は<strong>全員で腕立て1,000回</strong>。
            </li>
            <li>
              <i className="fa-solid fa-calendar-week" />
              来週は夏休みのため、週間チャレンジは1週間お休み（種目の選出なし）。
            </li>
          </ul>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------
  // レイド開催中
  // ---------------------------------------------------------------
  if (raid) {
    const maxValue = raid.contributors[0]?.value || 0;
    const block = raid.block;
    /** 「8/14」形式（日付キーから月日だけ） */
    const md = (dateKey: string) => dateKey.slice(5).replace('-', '/');
    return (
      <div className="fade-in">
        <ViewHeader
          icon="fa-dragon"
          title={RAID_TITLE}
          action={
            <span className={styles.date}>
              {formatDailyDateLabel(dailyMission.dateKey)}
            </span>
          }
        />

        <p className={styles.lead}>
          {RAID_MODE_LABEL}（{RAID_START_DATE_KEY.slice(5).replace('-', '/')}〜
          {RAID_END_DATE_KEY.slice(5).replace('-', '/')}）。
          {block ? (
            <>
              ここからの{block.dayCount}日（{md(block.startDateKey)}〜
              {md(block.endDateKey)}）は「{block.title}」の1種目だけ。
              日ごとに区切らず、
              <strong>{block.dayCount}日間の合計</strong>
              で1体のボスを削り切ります。前の日に積んだぶんは最終日まで残ります。
            </>
          ) : (
            <>
              今日の種目を全員で積み上げて、レイドボスの体力を削り切ります。
              個人の目標回数はありません。
            </>
          )}
        </p>

        <div className={`${styles.card} ${raid.cleared ? styles.cardDone : ''}`}>
          <div className={`${styles.badge} ${styles.raidBadge}`}>
            <i className={`fa-solid ${raid.cleared ? 'fa-circle-check' : 'fa-dragon'}`} />
            {raid.cleared
              ? '討伐完了'
              : block
                ? `通算 ${block.dayIndex} / ${block.dayCount}日目（Day ${raid.day}）`
                : `Day ${raid.day} / ${RAID_TOTAL_DAYS}`}
          </div>

          <div className={styles.exRow}>
            <span className={styles.exIcon}>
              <i className={`fa-solid ${ex?.icon || 'fa-dumbbell'}`} />
            </span>
            <span className={styles.exName}>{ex?.name || exerciseKey}</span>
          </div>
          {ex && (
            <ExerciseTagsRow
              exerciseKey={exerciseKey}
              tags={ex.tags || []}
              className={styles.exTags}
            />
          )}

          <div className={styles.raidGoalBox}>
            <span className={styles.targetLabel}>
              <i className="fa-solid fa-dragon" /> レイドボスの体力
              {block ? `（${block.dayCount}日通算）` : ''}
            </span>
            <span className={styles.targetValue}>
              {formatDailyCount(raid.goal)}
              <span className={styles.targetUnit}>{unit}</span>
            </span>
            {raid.perPerson != null && (
              <span className={styles.targetProb}>
                {block
                  ? `${md(block.startDateKey)}の前日にログインした ${raid.memberCount}人 × 1人${raid.perPerson}${unit}（${block.dayCount}日通算）`
                  : `昨日ログインした ${raid.memberCount}人 × 1人${raid.perPerson}${unit}`}
              </span>
            )}
            <span className={styles.targetProb}>{raid.label}</span>
          </div>

          {raid.perPerson != null && (
            <p className={styles.raidGoalNote}>
              <i className="fa-solid fa-users" />
              {block ? (
                <>
                  ボスの体力は
                  <strong>ブロック開始の前日のログイン人数</strong>
                  で決まります。{block.dayCount}日間ずっと同じ体力なので、
                  積み上げた割合の意味も途中で変わりません。
                </>
              ) : (
                <>
                  ボスの体力は<strong>前日のログイン人数</strong>で決まります。
                  0:00の時点で決まるので、今日どれだけ人が増えても体力は動きません。
                </>
              )}
            </p>
          )}

          <div className={styles.teamTotalRow}>
            <span className={styles.teamTotal}>
              {formatDailyCount(raid.totalValue)}
            </span>
            <span className={styles.teamGoal}>
              / {formatDailyCount(raid.goal)}
              {unit}
              {block && `（うち今日 ${formatDailyCount(raid.todayValue)}${unit}）`}
            </span>
          </div>

          <div className={styles.progressWrap}>
            <div className={styles.progressBar}>
              <div
                className={raid.cleared ? styles.progressFillDone : styles.progressFill}
                style={{ width: `${raid.percent}%` }}
              />
            </div>
            <div className={styles.progressText}>
              <span>{raid.percent}%</span>
              <span>
                {raid.cleared
                  ? '討伐完了！'
                  : `残り体力 ${formatDailyCount(raid.remaining)}${unit}`}
              </span>
            </div>
          </div>

          {ex?.rule && <p className={styles.rule}>{ex.rule}</p>}
        </div>

        <div className={styles.distCard}>
          <div className={styles.distHead}>
            <span>
              <i className="fa-solid fa-people-group" /> みんなの貢献
              {block ? `（${block.dayCount}日通算）` : ''}
            </span>
            <span className={styles.distCount}>
              {raid.activeCount}/{raid.contributors.length} 人が参加
            </span>
          </div>

          <ul className={styles.contribList}>
            {raid.contributors.map((c) => (
              <li
                key={c.userId}
                className={`${styles.contribRow} ${c.isMe ? styles.contribMe : ''}`}
              >
                <span className={styles.contribName}>{c.userName}</span>
                <span className={styles.contribBarWrap}>
                  <span
                    className={styles.contribBar}
                    style={{
                      width: `${raidContributionRatio(c.value, maxValue) * 100}%`,
                    }}
                  />
                </span>
                <span className={styles.contribValue}>
                  {formatDailyCount(c.value)}
                  <span className={styles.contribTarget}>
                    {' '}
                    {Math.round(c.share * 100)}%
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <p className={styles.distNote}>
            {block ? (
              <>
                並ぶのは今日ログインした人と、この{block.dayCount}
                日間で投稿した人。回数と％は
                {md(block.startDateKey)}からの通算です。 あなたの通算は{' '}
                {formatDailyCount(raid.myValue)}
                {unit}（うち今日 {formatDailyCount(raid.myTodayValue)}
                {unit}）。
              </>
            ) : (
              <>
                並ぶのは今日ログインした人だけ。右の％はみんなの合計に占める割合です。
                あなたの今日の合計は {formatDailyCount(raid.myValue)}
                {unit}。
              </>
            )}
          </p>
        </div>

        {inputOpen
          ? renderPostCard(
              `複数セットはまとめて入れてOK（セットごとに1件ずつ投稿されます）。投稿するとすぐレイドの${block ? `${block.dayCount}日通算` : '合計'}に加算されます（フリーモードの記録としても集計されます）。`
                + (isRaidInputGatedDay(dailyMission.dateKey)
                  ? ` ${RAID_INPUT_GATE_NOTE}`
                  : ''),
            )
          : renderLockedPostCard()}
      </div>
    );
  }

  // ---------------------------------------------------------------
  // 通常のデイリーミッション
  // ---------------------------------------------------------------
  const {
    target,
    cleared,
    totalValue,
    dateKey,
    peak,
    bestValue,
    peakSource,
    probability,
  } = dailyMission;
  const zone = dailyMission.zone ?? null;
  const zoneWeek = dailyMission.zoneWeek ?? null;
  const zoneRange = zone != null ? dailyZoneRepsRange(zone, peak) : null;
  // 今日の領域を引いた確率（残っていた領域の中での面積比）
  const zoneShare =
    zone != null && zoneWeek
      ? zoneWeek.weights[zoneWeek.pool.indexOf(zone)] ?? null
      : null;
  const percent = Math.min(100, Math.round((totalValue / target) * 100));
  const remaining = Math.max(0, target - totalValue);
  const clearedCount = dailyMission.participants.filter((p) => p.cleared).length;

  return (
    <div className="fade-in">
      <ViewHeader
        icon="fa-bullseye"
        title="デイリーミッション"
        action={<span className={styles.date}>{formatDailyDateLabel(dateKey)}</span>}
      />

      <p className={styles.lead}>
        全員が同じ種目に挑戦。目標回数は一人ひとり違います。
        その日の投稿を合計して達成を判定するので、何回かに分けてもOK。
      </p>

      <div className={`${styles.card} ${cleared ? styles.cardDone : ''}`}>
        <div className={styles.badge}>
          {cleared ? (
            <>
              <i className="fa-solid fa-circle-check" /> クリア済み
            </>
          ) : (
            <>
              <i className="fa-solid fa-fire" /> 挑戦中
            </>
          )}
        </div>

        <div className={styles.exRow}>
          <span className={styles.exIcon}>
            <i className={`fa-solid ${ex?.icon || 'fa-dumbbell'}`} />
          </span>
          <span className={styles.exName}>{ex?.name || exerciseKey}</span>
        </div>
        {ex && (
          <ExerciseTagsRow
            exerciseKey={exerciseKey}
            tags={ex.tags || []}
            className={styles.exTags}
          />
        )}

        <div className={styles.targetBox}>
          <span className={styles.targetLabel}>あなたの目標</span>
          <span className={styles.targetValue}>
            {target}
            <span className={styles.targetUnit}>{unit}</span>
          </span>
          {zone != null && zoneRange && (
            <span className={styles.targetZone}>
              今日の領域 {zone + 1}/{DAILY_ZONE_COUNT}（{zoneRange.min}〜
              {zoneRange.max}
              {unit}）
              {zoneShare != null && ` · この領域を引く確率 ${formatDailyZoneShare(zoneShare)}`}
            </span>
          )}
          <span className={styles.targetProb}>
            {zone != null ? '領域の中で' : ''}この数字を引く確率{' '}
            {formatDailyProbability(probability)}
          </span>
        </div>

        <div className={styles.progressWrap}>
          <div className={styles.progressBar}>
            <div
              className={cleared ? styles.progressFillDone : styles.progressFill}
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className={styles.progressText}>
            <span>
              今日の合計 {totalValue}
              {unit}
            </span>
            <span>
              {cleared ? '達成！' : `あと ${remaining}${unit}`}
            </span>
          </div>
        </div>

        {ex?.rule && <p className={styles.rule}>{ex.rule}</p>}
      </div>

      {team && (
        <div
          className={`${styles.distCard} ${team.cleared ? styles.teamDone : ''}`}
        >
          <div className={styles.distHead}>
            <span>
              <i className="fa-solid fa-people-group" /> みんなの合計
            </span>
            <span className={styles.distCount}>
              {team.activeCount}/{team.contributors.length} 人が投稿
            </span>
          </div>

          <div className={styles.teamTotalRow}>
            <span className={styles.teamTotal}>
              {formatDailyCount(team.totalValue)}
            </span>
            <span className={styles.teamGoal}>
              / {formatDailyCount(team.goal)}
              {unit}
            </span>
          </div>

          <div className={styles.progressWrap}>
            <div className={styles.progressBar}>
              <div
                className={
                  team.cleared ? styles.progressFillDone : styles.progressFill
                }
                style={{ width: `${team.percent}%` }}
              />
            </div>
            <div className={styles.progressText}>
              <span>{team.percent}%</span>
              <span>
                {team.cleared
                  ? 'みんなの目標を達成！'
                  : `あと ${formatDailyCount(team.remaining)}${unit}`}
              </span>
            </div>
          </div>

          <ul className={styles.contribList}>
            {team.contributors.map((c) => (
              <li
                key={c.userId}
                className={`${styles.contribRow} ${c.isMe ? styles.contribMe : ''}`}
              >
                <span className={styles.contribName}>
                  {c.cleared && (
                    <i className={`fa-solid fa-circle-check ${styles.contribCheck}`} />
                  )}
                  {c.userName}
                </span>
                <span className={styles.contribBarWrap}>
                  <span
                    className={c.cleared ? styles.contribBarDone : styles.contribBar}
                    style={{
                      width: `${
                        dailyContributionRatio(
                          c.value,
                          team.contributors[0]?.value || 0,
                        ) * 100
                      }%`,
                    }}
                  />
                </span>
                <span className={styles.contribValue}>
                  {formatDailyCount(c.value)}
                  <span className={styles.contribTarget}>/{c.target}</span>
                </span>
              </li>
            ))}
          </ul>

          <p className={styles.distNote}>
            今日ログインした人ぜんぶの合計。目標はみんなの目標を足した数字です。
          </p>
        </div>
      )}

      {dailyMission.participants.length > 0 && (
        <div className={styles.distCard}>
          <div className={styles.distHead}>
            <span>
              <i className="fa-solid fa-chart-simple" /> みんなの目標
            </span>
            <span className={styles.distCount}>
              {clearedCount}/{dailyMission.participants.length} 人クリア
            </span>
          </div>
          <DistributionChart
            participants={dailyMission.participants}
            unit={unit}
            peak={peak}
            zoneWeek={zoneWeek}
          />
          {zoneWeek && (
            <ul className={styles.zoneStrip} aria-label="今週の領域">
              {zoneWeek.days.map((d) => (
                <li
                  key={d.dateKey}
                  className={`${styles.zoneChip} ${
                    d.status === 'today'
                      ? styles.zoneChipToday
                      : d.status === 'past'
                        ? styles.zoneChipPast
                        : ''
                  }`}
                >
                  <span className={styles.zoneChipDay}>{d.weekday}</span>
                  <span className={styles.zoneChipName}>
                    {d.zone != null ? `領域${d.zone + 1}` : d.status === 'future' ? '？' : '—'}
                  </span>
                  {d.status === 'past' && d.cleared != null && (
                    <span className={styles.zoneChipRange}>
                      {d.cleared ? '✓' : '✗'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className={styles.distNote}>
            並ぶのは今日ログインした人だけ。名前の横の％は、その回数を引く確率です
            {zoneWeek ? '（その人の今日の領域の中での確率）' : ''}
            。
            {zoneWeek &&
              '点線は7つの領域（左端〜ピークを3等分、ピーク〜右端を4等分）。毎日、残っている領域から確率の面積に比例して1つ引きます（下の％が今日の抽選確率）。クリアするとその領域が消え、クリアしないと引いた領域は残って、代わりに残りの一番軽い領域が消えます。グレーは今週もう消えた領域（✓クリア / ✗未クリア）。'}
            目標は {peak}
            {unit} をピークに、大きい側を狭めた分布から一人ひとり抽選されます
            {peakSource === 'best'
              ? `（ピークはこの種目の過去最高 ${bestValue}${unit}）`
              : '（この種目はまだ投稿が無いので 30 がピーク）'}
            。
          </p>
        </div>
      )}

      {renderPostCard(
        '複数セットはセットごとに1件ずつ投稿され、フリーモードの記録としても集計されます。',
      )}
    </div>
  );
}
