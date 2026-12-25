// =====================================================================
// デイリーミッション Firestore オーケストレーション
// ⚠️ 既存 app.js の同名関数のミラー。両アプリが同じ
//    settings_free/daily_mission と posts_free を読み書きするため、
//    ドキュメント名・フィールド形状・冪等条件を変更しないこと。
// =====================================================================
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  buildDailyHistoryEntry,
  buildDailyParticipants,
  buildDailyZoneWeek,
  buildRaidHistoryEntry,
  dailyZoneWeekStartKey,
  DAILY_ZONE_START_DATE_KEY,
  dailyTargetProbability,
  getDailyBoundariesJST,
  getDailyDateKeyJST,
  generateDailyMissionTarget,
  dailyZoneDayFromHistory,
  dailyZonePastDateKeys,
  pickDailyMissionExercise,
  pushRecentMissionKeys,
  resolvePlannedDailyKey,
  sanitizeDailyMissionPlan,
  isDailyHistoryUpToDate,
  readCachedBestValue,
  resolveDailyPeak,
  staleDailyHistoryKeys,
  sumDailyTotals,
  type DailyHistoryEntry,
  type DailyZoneDayInput,
  type DailyZoneWeek,
  type DailyMission,
  type DailyMissionState,
} from './daily-mission';
import {
  applyRaidGoalOverride,
  bucketRaidTotals,
  buildRaidBlockResult,
  buildRaidDayResult,
  buildRaidProgress,
  buildRaidStandings,
  getRaidBlockForDate,
  getRaidBlockDayConfigs,
  getRaidDayConfig,
  isRaidMaintenanceDay,
  planRaidBlock,
  resolveRaidExerciseKey,
  resolveRaidMemberCount,
  sanitizeRaidExerciseOverrides,
  sanitizeRaidGoalOverrides,
  sanitizeRaidMemberCounts,
  countActiveUsersSince,
  getPreviousDateKey,
  RAID_BLOCKS,
  RAID_CONFIG_DOC,
  RAID_SCHEDULE,
  type RaidBlockResult,
  type RaidDayResult,
  type RaidOverrides,
  type RaidStanding,
} from './raid-mode';
import { loadFreeRaidState } from './free-raid-engine';
import type { FreeExerciseMap, Post, UserData } from './types';

const SETTINGS = 'settings_free';
const MISSION_DOC = 'daily_mission';
/** 運営が先の日ぶんを決めておくデイリーの予定表（管理画面から書く）。 */
const MISSION_PLAN_DOC = 'daily_mission_plan';
const POSTS = 'posts_free';

interface MissionDoc {
  dateKey?: string;
  exerciseKey?: string;
  recentKeys?: string[];
  peak?: number | null;
  bestValue?: number | null;
  /** bestValue がどの種目・どの日の締めで数えた値か（取り違え防止） */
  bestValueKey?: string | null;
  bestValueDateKey?: string | null;
  /** レイド開催日に記録する何日目か・目標回数（表示には使わず記録用） */
  raidDay?: number | null;
  raidGoal?: number | null;
  /**
   * 日ごとの確定内容（日付キー → DailyHistoryEntry ＋管理画面が書く
   * rerolledFrom / rerolledAt）。週次集計用で、表示には使わない。
   */
  history?: Record<string, unknown>;
}

/**
 * history.<日付キー> を merge で書くためのフィールド。
 * prune が true なら、古い日（DAILY_HISTORY_KEEP_DAYS 以上前）の削除も同じ書き込みで行う。
 * 日付が変わる書き込み（1日1回）のときだけ prune する。app.js: dailyHistoryFields
 */
function dailyHistoryFields(
  saved: MissionDoc,
  dateKey: string,
  entry: DailyHistoryEntry,
  prune: boolean,
): { history: Record<string, unknown> } {
  const history: Record<string, unknown> = { [dateKey]: entry };
  if (prune) {
    staleDailyHistoryKeys(saved.history, dateKey).forEach((k) => {
      history[k] = deleteField();
    });
  }
  return { history };
}

/**
 * ほかの書き込みが無い経路（当日分を読むだけの経路）で、history が
 * 今日の内容と食い違っていたときだけ書き足す。旧版（app.js の古いキャッシュ）が
 * その日を作った・管理画面で引き直した、などで history が欠けている日を埋める。
 * 表示を待たせないよう呼び出し側は await しない。app.js: ensureDailyHistory
 */
async function ensureDailyHistory(
  saved: MissionDoc,
  dateKey: string,
  entry: DailyHistoryEntry,
): Promise<void> {
  if (isDailyHistoryUpToDate(saved.history, dateKey, entry)) return;
  try {
    await setDoc(
      doc(db, SETTINGS, MISSION_DOC),
      dailyHistoryFields(saved, dateKey, entry, false),
      { merge: true },
    );
  } catch (e) {
    console.warn('[デイリーミッション] 履歴の記録に失敗（表示は続行）:', e);
  }
}

/**
 * 管理画面で設定された上書き（目標回数・種目）を読む。
 * 読めなければ空（＝コードの既定）で進める。ここで失敗して
 * レイドごと落とすより、既定の設定で開催を続けたほうが害が小さい。
 * app.js: getRaidOverrides
 */
export async function getRaidOverrides(): Promise<RaidOverrides> {
  try {
    const snap = await getDoc(doc(db, SETTINGS, RAID_CONFIG_DOC));
    if (!snap.exists()) return { goals: {}, exercises: {}, memberCounts: {} };
    const data = snap.data() as {
      goals?: unknown;
      exercises?: unknown;
      memberCounts?: unknown;
    };
    return {
      goals: sanitizeRaidGoalOverrides(data.goals),
      exercises: sanitizeRaidExerciseOverrides(data.exercises),
      memberCounts: sanitizeRaidMemberCounts(data.memberCounts),
    };
  } catch (e) {
    console.warn('[レイド] 管理画面の設定を読めませんでした（既定で続行）:', e);
    return { goals: {}, exercises: {}, memberCounts: {} };
  }
}

/**
 * 運営が決めたデイリーの予定表（日付キー → 種目キー）。
 * 読めなければ空（＝いつもどおりの抽選）で続ける。
 */
export async function getDailyMissionPlan(): Promise<Record<string, string>> {
  try {
    const snap = await getDoc(doc(db, SETTINGS, MISSION_PLAN_DOC));
    if (!snap.exists()) return {};
    return sanitizeDailyMissionPlan((snap.data() as { days?: unknown }).days);
  } catch (e) {
    console.warn('[デイリーミッション] 予定表を読めませんでした（抽選で続行）:', e);
    return {};
  }
}

/**
 * その日のログイン人数を記録する（増えたときだけ書く）。
 *
 * ボスの体力が「前日のログイン人数 × 1人あたり」で決まるので、
 * 翌日そのぶんを引けるように毎日残しておく必要がある。
 * `users.lastActiveDateKey` は最後に開いた日しか持たず、後から
 * 「その日ログインしていた人」を数え直せないため、開催中に見えた
 * 最大人数をここで確定させる。
 * app.js: recordRaidMemberCount
 */
export async function recordRaidMemberCount(
  dateKey: string,
  memberCount: number,
  known: Record<string, number>,
): Promise<void> {
  if (!(memberCount > 0)) return;
  if ((known[dateKey] || 0) >= memberCount) return;
  try {
    await setDoc(
      doc(db, SETTINGS, RAID_CONFIG_DOC),
      { memberCounts: { [dateKey]: memberCount } },
      { merge: true },
    );
  } catch (e) {
    // 書けなくても当日の表示は出せる（成績表の目標が投稿者数基準になるだけ）
    console.warn('[レイド] 人数の記録に失敗:', e);
  }
}

/** 個人目標の抽選を行わない日（レイド）のミッション。 */
function toRaidMission(
  dateKey: string,
  exerciseKey: string,
  raid: ReturnType<typeof getRaidDayConfig>,
): DailyMission {
  return {
    dateKey,
    exerciseKey,
    peak: 0,
    bestValue: 0,
    peakSource: 'default',
    raid,
  };
}

/**
 * その種目の過去最高回数（ユーザーをまたいだ全投稿の最大値）。
 * 当日ぶんは除外する。含めると、その日の投稿でピークが動いて
 * 全員の目標が途中で変わってしまうため。
 * exerciseType の等値だけで引き（複合インデックス不要）、日付は手元で絞る。
 * app.js: getExerciseBestValue
 */
export async function getExerciseBestValue(
  exerciseKey: string,
  before: Date,
): Promise<number> {
  const snap = await getDocs(
    query(collection(db, POSTS), where('exerciseType', '==', exerciseKey)),
  );
  let best = 0;
  snap.docs.forEach((d) => {
    const post = d.data() as Post;
    const ts = post.timestamp?.toDate?.();
    // timestamp 未確定（serverTimestamp 反映待ち）＝ついさっきの投稿なので除外
    if (!ts || ts >= before) return;
    const v = Number(post.value) || 0;
    if (v > best) best = v;
  });
  return best;
}

/** 保存済みの値・過去最高から、その日のピーク回数を組み立てる。 */
function toMission(
  dateKey: string,
  exerciseKey: string,
  bestValue: number,
): DailyMission {
  const best = Number(bestValue) || 0;
  return {
    dateKey,
    exerciseKey,
    peak: resolveDailyPeak(best),
    bestValue: best,
    peakSource: best > 0 ? 'best' : 'default',
  };
}

/**
 * 今日のミッションを取得。未生成なら生成して保存する（冪等）。
 * 選出は日付キーだけをシードにする決定的処理なので、保存に失敗しても
 * 全ユーザーで同じ種目になり表示は破綻しない。ピーク回数も当日ぶんを
 * 除いた過去最高から決まるため、どの端末でも同じ値になる。
 * app.js: getOrCreateDailyMission
 */
export async function getOrCreateDailyMission(
  freeExercises: FreeExerciseMap,
  now: Date = new Date(),
  /** 呼び出し側で既に読んでいれば渡す（同じ設定を二度読まないため）。 */
  presetOverrides?: RaidOverrides,
): Promise<DailyMission | null> {
  const dateKey = getDailyDateKeyJST(now);
  const ref = doc(db, SETTINGS, MISSION_DOC);

  let saved: MissionDoc = {};
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) saved = snap.data() as MissionDoc;
  } catch (e) {
    console.warn('[デイリーミッション] 取得失敗、ローカル生成にフォールバック:', e);
  }

  // レイド開催日: 個人目標の抽選も過去最高回数の集計も要らないので先に返す。
  // 種目が引き当てられない（対象の種目が未登録）日は通常のミッションに戻す。
  const scheduled = getRaidDayConfig(dateKey);
  if (scheduled) {
    // 種目・目標回数とも管理画面で上書きできる。毎回読み直すので、
    // 開催中に変更してもリロードだけで全員に反映される
    const overrides = presetOverrides || (await getRaidOverrides());
    const raidKey = resolveRaidExerciseKey(
      scheduled,
      freeExercises,
      overrides.exercises,
    );
    if (raidKey) {
      const raidConfig = applyRaidGoalOverride(scheduled, overrides.goals);
      const raidHistory = buildRaidHistoryEntry(
        raidKey,
        raidConfig.day,
        raidConfig.goal,
      );
      // 書き込みは日付が変わった1回だけ（recentKeys を毎回積み増さないため）
      if (saved.dateKey !== dateKey) {
        const prevKeys = Array.isArray(saved.recentKeys) ? saved.recentKeys : [];
        try {
          await setDoc(
            ref,
            {
              dateKey,
              exerciseKey: raidKey,
              raidDay: raidConfig.day,
              raidGoal: raidConfig.goal,
              recentKeys: pushRecentMissionKeys(prevKeys, raidKey),
              // 個人目標を使わない日なので、前日のピーク情報は残さず潰す
              peak: null,
              bestValue: null,
              bestValueKey: null,
              bestValueDateKey: null,
              ...dailyHistoryFields(saved, dateKey, raidHistory, true),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch (e) {
          console.warn('[レイド] 保存失敗（表示は続行）:', e);
        }
      } else {
        // 開催中に管理画面で目標・種目を変えたときも記録を追従させる
        void ensureDailyHistory(saved, dateKey, raidHistory);
      }
      return toRaidMission(dateKey, raidKey, raidConfig);
    }
    console.warn(
      '[レイド] 対象種目が見つからないため通常のデイリーミッションで進めます:',
      scheduled.nameHints,
    );
  }

  /**
   * 過去最高回数を引く。引けなかったら null を返す（0 と区別する）。
   * 失敗を 0 として保存すると、その日いっぱい既定ピークのまま固定されてしまう。
   */
  const resolveBest = async (key: string): Promise<number | null> => {
    try {
      return await getExerciseBestValue(key, getDailyBoundariesJST(dateKey).start);
    } catch (e) {
      console.warn('[デイリーミッション] 過去最高回数の取得に失敗:', e);
      return null;
    }
  };

  /**
   * 過去最高回数を「どの種目・どの日の値か」とセットで書くためのフィールド。
   * 引けなかったときは古い値を残さず null で潰し、次の読み込みで引き直させる。
   */
  const bestFields = (key: string, bestValue: number | null): MissionDoc =>
    bestValue == null
      ? { bestValue: null, bestValueKey: null, bestValueDateKey: null, peak: null }
      : {
          bestValue,
          bestValueKey: key,
          bestValueDateKey: dateKey,
          peak: resolveDailyPeak(bestValue),
        };

  // 運営が決めた日はその種目にする。旧版（app.js）が先に抽選で書いていても、
  // 食い違っていればここで予定どおりに書き直す
  const plannedKey = resolvePlannedDailyKey(
    await getDailyMissionPlan(),
    dateKey,
    freeExercises,
  );

  // 当日分が既にあり、その種目が今も存在すればそれを使う
  if (
    saved.dateKey === dateKey &&
    saved.exerciseKey &&
    freeExercises[saved.exerciseKey] &&
    (!plannedKey || plannedKey === saved.exerciseKey)
  ) {
    const savedKey = saved.exerciseKey;
    // 今日のこの種目の値だと確認できたときだけキャッシュを使う。
    // 別種目・別日の値や旧バージョンの書き込みは信用せず引き直す。
    const cached = readCachedBestValue(saved, dateKey, savedKey);
    if (cached != null) {
      void ensureDailyHistory(
        saved,
        dateKey,
        buildDailyHistoryEntry(savedKey, cached),
      );
      return toMission(dateKey, savedKey, cached);
    }

    const bestValue = await resolveBest(savedKey);
    try {
      await setDoc(
        ref,
        {
          ...bestFields(savedKey, bestValue),
          ...dailyHistoryFields(
            saved,
            dateKey,
            buildDailyHistoryEntry(savedKey, bestValue),
            false,
          ),
        },
        { merge: true },
      );
    } catch {
      // 書けなくても各端末で同じ値を再計算できる
    }
    return toMission(dateKey, savedKey, bestValue ?? 0);
  }

  const recentKeys = Array.isArray(saved.recentKeys) ? saved.recentKeys : [];
  const exerciseKey =
    plannedKey || pickDailyMissionExercise(dateKey, freeExercises, recentKeys);
  if (!exerciseKey) return null;

  const bestValue = await resolveBest(exerciseKey);

  try {
    await setDoc(
      ref,
      {
        dateKey,
        exerciseKey,
        ...bestFields(exerciseKey, bestValue),
        recentKeys: pushRecentMissionKeys(recentKeys, exerciseKey),
        ...dailyHistoryFields(
          saved,
          dateKey,
          buildDailyHistoryEntry(exerciseKey, bestValue),
          true,
        ),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (e) {
    console.warn('[デイリーミッション] 保存失敗（表示は続行）:', e);
  }

  return toMission(dateKey, exerciseKey, bestValue ?? 0);
}

/**
 * その日の「全ユーザー」の合計回数を userId→合計 で返す。
 * 1回で目標に届かなくても、その日の投稿を積み上げて達成できる。
 * timestamp の単一フィールド範囲検索だけで済ませ（複合インデックス不要）、
 * exerciseType の絞り込みはクライアント側で行う。1クエリで全員分そろう。
 * app.js: getDailyMissionTotals
 */
export async function getDailyMissionTotals(
  dateKey: string,
  exerciseKey: string,
): Promise<Record<string, number>> {
  const { start, end } = getDailyBoundariesJST(dateKey);
  const snap = await getDocs(
    query(
      collection(db, POSTS),
      where('timestamp', '>=', Timestamp.fromDate(start)),
      where('timestamp', '<', Timestamp.fromDate(end)),
    ),
  );
  return sumDailyTotals(
    snap.docs.map((d) => d.data() as Post),
    exerciseKey,
  );
}

/**
 * 期間ぶんの投稿を日ごと・ユーザーごとに合計する。
 * 通算ブロックの進捗は「開始日から今日まで」の合計なので、
 * その日ぶんだけを引く getDailyMissionTotals では足りない。
 * timestamp の単一フィールド範囲検索1回で期間ぶんを取り、手元で振り分ける。
 * app.js: getRaidRangeTotals
 */
export async function getRaidRangeTotals(
  fromDateKey: string,
  throughDateKey: string,
  /** 日付キー→その日の種目キー。載っていない日は数えない */
  exerciseKeyByDate: Record<string, string>,
): Promise<{
  /** 期間ぶんの通算 userId→合計回数 */
  cumulative: Record<string, number>;
  /** 日付キー→userId→合計回数 */
  byDay: Record<string, Record<string, number>>;
}> {
  const { start } = getDailyBoundariesJST(fromDateKey);
  const { end } = getDailyBoundariesJST(throughDateKey);
  const snap = await getDocs(
    query(
      collection(db, POSTS),
      where('timestamp', '>=', Timestamp.fromDate(start)),
      where('timestamp', '<', Timestamp.fromDate(end)),
    ),
  );
  const posts = snap.docs
    .map((d) => d.data() as Post)
    .map((p) => ({
      userId: p.userId,
      exerciseType: p.exerciseType,
      value: Number(p.value) || 0,
      // timestamp 未確定（serverTimestamp 反映待ち）の投稿は日を決められない
      date: p.timestamp?.toDate?.() as Date,
    }))
    .filter((p) => !!p.date);

  const byDay = bucketRaidTotals(posts, exerciseKeyByDate);
  const cumulative: Record<string, number> = {};
  Object.values(byDay).forEach((day) => {
    Object.entries(day).forEach(([userId, value]) => {
      cumulative[userId] = (cumulative[userId] || 0) + value;
    });
  });
  return { cumulative, byDay };
}

interface DailyZoneContext {
  pastDays: DailyZoneDayInput[];
  /** 日付キー → userId → その日の種目の合計回数 */
  totalsByDay: Record<string, Record<string, number>>;
}

/**
 * 今週の今日より前の日（月曜〜昨日）の種目・ピークと、全員の合計を集める。
 * 種目とピークは history.<日付キー>、合計は期間ぶんの投稿1クエリから。
 * ピークが記録されていない日だけ、その日より前の過去最高から求め直す。
 * 領域導入前の週は null。app.js: loadDailyZoneContext
 */
async function loadDailyZoneContext(
  todayKey: string,
): Promise<DailyZoneContext | null> {
  if (dailyZoneWeekStartKey(todayKey) < DAILY_ZONE_START_DATE_KEY) return null;
  const keys = dailyZonePastDateKeys(todayKey);
  if (keys.length === 0) return { pastDays: [], totalsByDay: {} };

  const snap = await getDoc(doc(db, SETTINGS, MISSION_DOC));
  const history = ((snap.exists() ? snap.data() : {}) as MissionDoc).history || {};
  const pastDays = await Promise.all(
    keys.map(async (key) => {
      const day = dailyZoneDayFromHistory(key, history[key]);
      if (day.kind === 'normal' && day.peak == null && day.exerciseKey) {
        const best = await getExerciseBestValue(
          day.exerciseKey,
          getDailyBoundariesJST(key).start,
        );
        return { ...day, peak: resolveDailyPeak(best) };
      }
      return day;
    }),
  );

  const keyByDate: Record<string, string> = {};
  pastDays.forEach((d) => {
    if (d.kind === 'normal' && d.exerciseKey) keyByDate[d.dateKey] = d.exerciseKey;
  });
  const totalsByDay =
    Object.keys(keyByDate).length > 0
      ? (await getRaidRangeTotals(keys[0], keys[keys.length - 1], keyByDate)).byDay
      : {};
  return { pastDays, totalsByDay };
}

/**
 * ミッション本体＋自分の達成状況＋全員の目標をまとめて解決。
 * 目標はシードから決まるので、他ユーザーの回数を保存・取得する必要はない。
 * app.js: loadDailyMissionState
 */
export async function loadDailyMissionState(
  userId: string,
  freeExercises: FreeExerciseMap,
  usersMap: Record<string, UserData> = {},
  now: Date = new Date(),
): Promise<DailyMissionState | null> {
  // レイド開始前のメンテナンス日はミッションを出さず、告知だけを返す。
  const maintenanceDateKey = getDailyDateKeyJST(now);
  if (isRaidMaintenanceDay(maintenanceDateKey)) {
    return {
      dateKey: maintenanceDateKey,
      exerciseKey: '',
      target: 0,
      // 未クリア扱いにして、タブのドット・起動時の自動遷移で告知を届ける
      cleared: false,
      totalValue: 0,
      probability: 0,
      peak: 0,
      bestValue: 0,
      peakSource: 'default',
      participants: [],
      raid: null,
      maintenance: true,
    };
  }

  // 年末年始レイドの期間中。デイリーの種目は選ばず、保存もしない
  const freeRaid = await loadFreeRaidState(userId, freeExercises, usersMap, now);
  if (freeRaid) {
    return {
      dateKey: freeRaid.dateKey,
      exerciseKey: '',
      target: 0,
      // 夏のレイドと同じく「今日1回でも積んだか」（タブのドット用）
      cleared: freeRaid.me.todayPoints > 0,
      totalValue: 0,
      probability: 0,
      peak: 0,
      bestValue: 0,
      peakSource: 'default',
      participants: [],
      raid: null,
      freeRaid,
      maintenance: false,
    };
  }

  // レイド日は設定と人数記録の両方でこれを使うので、1回だけ読む
  const overrides = getRaidDayConfig(maintenanceDateKey)
    ? await getRaidOverrides()
    : undefined;

  const mission = await getOrCreateDailyMission(freeExercises, now, overrides);
  if (!mission) return null;

  // 自分が usersMap に無い場合（初回ログイン直後など）も必ず並べる
  const usersWithMe: Record<string, UserData> = { ...usersMap };
  if (!usersWithMe[userId]) usersWithMe[userId] = {};

  // レイド開催日: 個人目標は無く、全員の合計だけで達成を判定する
  if (mission.raid) {
    // 通算ブロックの日は、ブロック開始日から今日までを積み上げて見る
    const block = getRaidBlockForDate(mission.dateKey);
    const blockPlan = block ? planRaidBlock(block, overrides?.goals) : null;
    let raidTotals: Record<string, number> = {};
    let todayTotals: Record<string, number> | null = null;
    try {
      if (block) {
        // ブロックの各日の種目は管理画面で日ごとに指定できるので、日ごとに引き当てる
        const keyByDate: Record<string, string> = {};
        getRaidBlockDayConfigs(block)
          .filter((c) => c.dateKey <= mission.dateKey)
          .forEach((c) => {
            const key = resolveRaidExerciseKey(
              c,
              freeExercises,
              overrides?.exercises,
            );
            if (key) keyByDate[c.dateKey] = key;
          });
        const range = await getRaidRangeTotals(
          block.dateKeys[0],
          mission.dateKey,
          keyByDate,
        );
        raidTotals = range.cumulative;
        todayTotals = range.byDay[mission.dateKey] || {};
      } else {
        raidTotals = await getDailyMissionTotals(
          mission.dateKey,
          mission.exerciseKey,
        );
      }
    } catch (e) {
      console.warn('[レイド] 集計に失敗:', e);
    }
    const raid = buildRaidProgress({
      usersMap: usersWithMe,
      dateKey: mission.dateKey,
      totals: raidTotals,
      myUserId: userId,
      config: mission.raid,
      memberCounts: overrides?.memberCounts,
      blockPlan,
      todayTotals,
    });
    // 翌日のボス体力に使うので、今日ログインした人数を毎日残す
    // （固定目標の日でも、その翌日が人数割なら必要になる）
    void recordRaidMemberCount(
      mission.dateKey,
      countActiveUsersSince(usersWithMe, mission.dateKey),
      overrides?.memberCounts || {},
    );
    return {
      dateKey: mission.dateKey,
      exerciseKey: mission.exerciseKey,
      target: 0,
      totalValue: raid.myValue,
      // レイド中の「クリア済み」は自分が今日1回でも積んだか（タブのドット用）。
      // 通算ブロックでも見るのは今日ぶん——前の日の積み上げで今日の催促が
      // 消えてしまうと、通算のいちばん大事な「毎日積む」が伝わらない
      cleared: raid.myTodayValue > 0,
      probability: 0,
      peak: 0,
      bestValue: 0,
      peakSource: 'default',
      participants: [],
      raid,
      maintenance: false,
    };
  }

  // 今週ここまでの消化から、一人ひとりの今日の領域を決める。
  // 読めなかったときは全域から（目標が変わりうるので警告だけ残す）
  let zoneContext: DailyZoneContext | null = null;
  try {
    zoneContext = await loadDailyZoneContext(mission.dateKey);
  } catch (e) {
    console.warn('[デイリーミッション] 今週の領域の集計に失敗:', e);
  }
  const zoneWeekOf = (uid: string): DailyZoneWeek | null =>
    zoneContext
      ? buildDailyZoneWeek(
          uid,
          mission.dateKey,
          zoneContext.pastDays,
          zoneContext.totalsByDay,
          mission.peak,
        )
      : null;
  const myZoneWeek = zoneWeekOf(userId);
  const zone = myZoneWeek ? myZoneWeek.zone : null;
  const zones: Record<string, number | null> = {};
  Object.keys(usersWithMe).forEach((uid) => {
    zones[uid] = uid === userId ? zone : zoneWeekOf(uid)?.zone ?? null;
  });

  const target = generateDailyMissionTarget(
    userId,
    mission.dateKey,
    mission.exerciseKey,
    mission.peak,
    zone,
  );

  let totals: Record<string, number> = {};
  try {
    totals = await getDailyMissionTotals(mission.dateKey, mission.exerciseKey);
  } catch (e) {
    console.warn('[デイリーミッション] クリア判定に失敗:', e);
  }

  const participants = buildDailyParticipants({
    usersMap: usersWithMe,
    dateKey: mission.dateKey,
    exerciseKey: mission.exerciseKey,
    totals,
    myUserId: userId,
    peak: mission.peak,
    zones,
  });

  const totalValue = totals[userId] || 0;
  return {
    dateKey: mission.dateKey,
    exerciseKey: mission.exerciseKey,
    target,
    totalValue,
    cleared: totalValue >= target,
    probability: dailyTargetProbability(target, mission.peak, zone),
    zone,
    zoneWeek: myZoneWeek,
    peak: mission.peak,
    bestValue: mission.bestValue,
    peakSource: mission.peakSource,
    participants,
    raid: null,
    maintenance: false,
  };
}

// ---------------------------------------------------------------------
// レイドの積み上げ得点（レイドモードの成績表）
// ---------------------------------------------------------------------

export interface RaidScoreboard {
  /** 開催済みの日だけ（今日を含む）。新しい日が先頭 */
  days: RaidDayResult[];
  /** 開催済みの日を含む通算ブロックの結果。新しいブロックが先頭 */
  blocks: RaidBlockResult[];
  standings: RaidStanding[];
  /** 開催済み日数 */
  playedDays: number;
}

/**
 * レイド期間の投稿をまとめて取り、日ごとの結果と積み上げ得点を作る。
 * 期間ぶんを1クエリで引いて手元で日別に振り分けるので、
 * 日数が増えても読み取りは1回のまま（複合インデックスも要らない）。
 * app.js: loadRaidScoreboard
 */
export async function loadRaidScoreboard(
  userId: string,
  freeExercises: FreeExerciseMap,
  usersMap: Record<string, UserData> = {},
  now: Date = new Date(),
): Promise<RaidScoreboard> {
  const todayKey = getDailyDateKeyJST(now);
  // まだ来ていない日は集計しない（0点の行が並ぶだけなので）
  const played = RAID_SCHEDULE.filter((d) => d.dateKey <= todayKey);
  if (played.length === 0) {
    return { days: [], blocks: [], standings: [], playedDays: 0 };
  }

  const overrides = await getRaidOverrides();
  const exerciseKeyByDate: Record<string, string> = {};
  const resolved = played.map((config) => {
    const key = resolveRaidExerciseKey(
      config,
      freeExercises,
      overrides.exercises,
    );
    if (key) exerciseKeyByDate[config.dateKey] = key;
    return { config: applyRaidGoalOverride(config, overrides.goals), key };
  });

  // 期間の投稿を1クエリで取得（timestamp の単一フィールド範囲検索のみ）
  const rangeStart = getDailyBoundariesJST(played[0].dateKey).start;
  const rangeEnd = getDailyBoundariesJST(played[played.length - 1].dateKey).end;
  let posts: Array<{
    userId: string;
    exerciseType: string;
    value: number;
    date: Date;
  }> = [];
  try {
    const snap = await getDocs(
      query(
        collection(db, POSTS),
        where('timestamp', '>=', Timestamp.fromDate(rangeStart)),
        where('timestamp', '<', Timestamp.fromDate(rangeEnd)),
      ),
    );
    posts = snap.docs
      .map((d) => d.data() as Post)
      .map((p) => ({
        userId: p.userId,
        exerciseType: p.exerciseType,
        value: Number(p.value) || 0,
        // timestamp 未確定（serverTimestamp 反映待ち）の投稿は日を決められない
        date: p.timestamp?.toDate?.() as Date,
      }))
      .filter((p) => !!p.date);
  } catch (e) {
    console.warn('[レイド] 得点の集計に失敗:', e);
  }

  const totalsByDay = bucketRaidTotals(posts, exerciseKeyByDate);

  const users: Record<string, UserData> = { ...usersMap };
  if (!users[userId]) users[userId] = {};

  const days = resolved.map(({ config, key }) =>
    buildRaidDayResult(
      config,
      key,
      totalsByDay[config.dateKey] || {},
      users,
      userId,
      // ボスの体力は前日のログイン人数で決まる
      overrides.memberCounts[getPreviousDateKey(config.dateKey)],
    ),
  );

  // 通算ブロックは日ごとに区切らず、開催済みの日をまとめて1体ぶんにする
  const blocks = RAID_BLOCKS.map((block) => {
    const blockDays = days.filter((d) => d.blockId === block.id);
    if (blockDays.length === 0) return null;
    const members = resolveRaidMemberCount(
      block.dateKeys[0],
      overrides.memberCounts,
      users,
    );
    return buildRaidBlockResult(
      planRaidBlock(block, overrides.goals),
      blockDays,
      members.count,
      users,
      userId,
    );
  }).filter((b): b is RaidBlockResult => b !== null);

  return {
    days: [...days].reverse(),
    blocks: [...blocks].reverse(),
    standings: buildRaidStandings(days, users, userId),
    playedDays: days.length,
  };
}
