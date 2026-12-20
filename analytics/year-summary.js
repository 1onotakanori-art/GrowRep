/**
 * 年間まとめ（1人1枚カード）用の集計
 * --------------------------------------------------------------
 * export-firestore.js が出した dataset.json を読み、メンバーごとの
 * 一年の記録を year-summary.json にまとめる。数値はここで確定させ、
 * カード（year-card.js）とひとこと（Claude）はこの値だけを使う。
 *
 * 使い方:
 *   node year-summary.js                          # exports 内の最新日付
 *   node year-summary.js --date=2026-12-27        # 日付指定
 *   node year-summary.js --dataset=path/to/dataset.json --year=2026
 *
 * 出力: exports/<日付>/year-summary.json
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDailyMissionDigest, dateKeyJST } from './daily-analytics.js';
import { buildChallengeSections } from './weekly-analytics.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DAY = 24 * 60 * 60 * 1000;

/** 夏のレイド期間（web/src/lib/raid-mode.ts と同じ） */
export const RAID_START_DATE_KEY = '2026-08-09';
export const RAID_END_DATE_KEY = '2026-08-16';
/** デイリーミッション開始日（PR #20, 2026-07-27） */
export const DAILY_START_DATE_KEY = '2026-07-27';

/**
 * レーダーの5つの軸と、まとめる部位タグ（本人指定 2026-12-21）。
 * 体幹は腹、肘・前腕は腕。全身は数えない。
 */
export const RADAR_AXES = [
  { id: 'chestShoulder', label: '胸肩', tags: ['胸', '肩'] },
  { id: 'arm', label: '腕', tags: ['腕', '肘', '前腕'] },
  { id: 'abs', label: '腹', tags: ['腹', '体幹'] },
  { id: 'leg', label: '脚', tags: ['脚'] },
  { id: 'back', label: '背中', tags: ['背中'] },
];

/** 同じ種目の全員の年間ベストの中での位置（0〜100、高いほど上）。比べる相手がいなければ null */
export function percentileRank(sorted, v) {
  const n = sorted.length;
  if (n < 2) return null;
  let below = 0;
  let equal = 0;
  for (const x of sorted) {
    if (x < v) below += 1;
    else if (x === v) equal += 1;
  }
  return Math.round(((below + equal / 2) / n) * 1000) / 10;
}

/**
 * 月間チャンプ：各月のダービー（その月の週間チャレンジ得点の合計）で1位の人。
 * weekly-analytics.js のダービー計算を、月末の時点で export した体で月ごとに回す。
 * 月が締まっていない月（monthOver=false）は数えない。
 */
function monthlyChampions(ds, ctx, year) {
  const nowMs = tsMs(ds.meta?.exportedAt) || Date.now();
  const byUid = {};
  const months = [];
  for (let month = 1; month <= 12; month++) {
    // その月のダービー最終日（翌月の第1月曜の前日）の 23:00 JST
    const firstMon = (y, m) => {
      const d = Date.UTC(y, m - 1, 1);
      return d + ((8 - new Date(d).getUTCDay()) % 7) * DAY;
    };
    const ny = month === 12 ? year + 1 : year;
    const nm = month === 12 ? 1 : month + 1;
    const derbyEnd = firstMon(ny, nm) - DAY; // UTC 0:00 をその日付として扱う
    const at = Math.min(derbyEnd + 14 * 3600 * 1000, nowMs); // = その日の 23:00 JST
    if (at < firstMon(year, month)) continue;
    let derby = null;
    try {
      derby = buildChallengeSections(
        { ...ds, meta: { ...ds.meta, exportedAt: new Date(at).toISOString() } },
        ctx.exByKey,
        ctx.nameOf
      ).monthlyDerby;
    } catch (err) {
      console.warn(`[year] ${month}月のダービーを計算できませんでした: ${err.message}`);
      continue;
    }
    if (!derby || derby.year !== year || derby.month !== month || !derby.monthOver) continue;
    const winners = (derby.standings || []).filter((s) => s.rank === 1 && s.total > 0);
    for (const w of winners) byUid[w.uid] = (byUid[w.uid] || 0) + 1;
    months.push({ month, winners: winners.map((w) => w.userName) });
  }
  return { byUid, months };
}

/** 種目名から単位を推測（web/src/lib/daily-mission.ts の guessExerciseUnit と同じ） */
export function unitOf(name) {
  const n = name || '';
  if (n.includes('秒')) return '秒';
  if (n.includes('セット')) return 'セット';
  if (n.includes('分')) return '分';
  return '回';
}

function tsMs(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

function shiftKey(dateKey, days) {
  const t = Date.parse(`${dateKey}T00:00:00+09:00`) + days * DAY;
  return dateKeyJST(t);
}

/** 日付キーの集合から最長連続日数 */
export function longestStreak(dateKeys) {
  const sorted = [...new Set(dateKeys)].sort();
  let best = 0;
  let cur = 0;
  let prev = null;
  for (const k of sorted) {
    cur = prev && shiftKey(prev, 1) === k ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = k;
  }
  return best;
}

/** 大きいほど良い値の順位（同値は同順位）。values: uid → number */
function rankOf(values, uid) {
  const mine = values[uid];
  if (mine === undefined || mine === null) return null;
  return 1 + Object.values(values).filter((v) => v > mine).length;
}

/**
 * デイリーミッションのクリア日数を、週ごとに buildDailyMissionDigest を回して合計する
 * （アプリと同じ目標回数の抽選・判定をそのまま使う）。
 */
function dailyClears(ds, ctx, year) {
  const nowMs = tsMs(ds.meta?.exportedAt) || Date.now();
  const byName = {};
  // 最初の日曜（デイリー開始の週の終わり）から、毎週日曜 23:59 JST に export した体で回す
  let sunday = DAILY_START_DATE_KEY;
  while (new Date(`${sunday}T12:00:00+09:00`).getUTCDay() !== 0) sunday = shiftKey(sunday, 1);
  const lastDay = `${year}-12-31`;
  for (;;) {
    const monday = shiftKey(sunday, -6);
    if (monday > lastDay || Date.parse(`${monday}T00:00:00+09:00`) > nowMs) break;
    const at = Date.parse(`${sunday}T23:59:00+09:00`);
    const capped = Math.min(at, nowMs);
    const digest = buildDailyMissionDigest(
      { ...ds, meta: { ...ds.meta, exportedAt: new Date(capped).toISOString() } },
      ctx
    );
    for (const u of digest?.perUser || []) {
      byName[u.userName] = byName[u.userName] || { clearDays: 0, bestStreakInWeek: 0 };
      byName[u.userName].clearDays += u.clearDays || 0;
      byName[u.userName].bestStreakInWeek = Math.max(byName[u.userName].bestStreakInWeek, u.clearStreak || 0);
    }
    sunday = shiftKey(sunday, 7);
  }
  return byName;
}

/**
 * 自己ベスト更新の回数。posts は1人分。種目ごとに時刻順で見て、
 * それまでのベストを超えた投稿を1回と数える（バーバリアンは短いほど良い）。
 * top: 更新回数の多い種目（同数なら最初→最後の伸びが大きい順）上位3つ
 */
export function personalBests(posts, exByKey) {
  const byEx = new Map();
  for (const p of posts.slice().sort((a, b) => a.t - b.t)) {
    if (!(p.value > 0)) continue;
    const ex = exByKey.get(p.exerciseKey);
    const bar = !!ex?.barbarian;
    const e = byEx.get(p.exerciseKey);
    if (!e) {
      byEx.set(p.exerciseKey, { name: ex?.name || p.exerciseKey, unit: unitOf(ex?.name), bar, count: 0, from: p.value, to: p.value });
      continue;
    }
    if (bar ? p.value < e.to : p.value > e.to) {
      e.count += 1;
      e.to = p.value;
    }
  }
  const list = [...byEx.values()].filter((e) => e.count > 0);
  const gain = (e) => (e.bar ? (e.from - e.to) / e.from : (e.to - e.from) / e.from);
  const top = list
    .sort((a, b) => b.count - a.count || gain(b) - gain(a))
    .slice(0, 3)
    .map(({ name, unit, count, from, to }) => ({ name, unit, count, from, to }));
  return { total: list.reduce((s, e) => s + e.count, 0), top };
}

export function buildYearSummary(ds, { year = 2026 } = {}) {
  const yearStr = String(year);
  const exByKey = new Map((ds.exercises || []).map((e) => [e.key, e]));
  const users = (ds.users || []).filter((u) => !u.isGuest);
  const nameOf = (uid) => ds.users.find((u) => u.uid === uid)?.userName || uid || '不明';
  const memberUids = new Set(users.map((u) => u.uid));

  const allPosts = (ds.posts || [])
    .map((p) => ({ ...p, t: tsMs(p.timestamp), value: Number(p.value) || 0 }))
    .filter((p) => p.uid && p.t !== null)
    .map((p) => ({ ...p, dateKey: dateKeyJST(p.t) }))
    .filter((p) => p.dateKey.startsWith(yearStr));
  // 夏のレイド期間中のレイド種目への投稿は、1日に何十回も積み上げる特別な投稿なので
  // 投稿数・種目・自己ベスト・レーダーからは外す（活動した日・連続・レイドの貢献には数える）
  const isRaidPost = (p) =>
    p.dateKey >= RAID_START_DATE_KEY &&
    p.dateKey <= RAID_END_DATE_KEY &&
    (exByKey.get(p.exerciseKey)?.tags || []).includes('レイド');
  const posts = allPosts.filter((p) => !isRaidPost(p));

  // ---- メンバー間の順位づけに使う値 ----
  const postCount = {};
  const activeDays = {};
  const streak = {};
  const likesReceived = {};
  const prCount = {};
  for (const uid of memberUids) {
    const mine = posts.filter((p) => p.uid === uid);
    const mineAll = allPosts.filter((p) => p.uid === uid);
    postCount[uid] = mine.length;
    activeDays[uid] = new Set(mineAll.map((p) => p.dateKey)).size;
    streak[uid] = longestStreak(mineAll.map((p) => p.dateKey));
    likesReceived[uid] = mine.reduce((s, p) => s + (p.likes?.length || 0), 0);
    prCount[uid] = personalBests(mine, exByKey).total;
  }

  // ---- 週間チャレンジ（確定週のチャンプ） ----
  const champs = (ds.weeklyChampions || []).filter((c) => String(c.year || '').startsWith(yearStr) || String(c.id || '').startsWith(yearStr));
  const champCount = {};
  const predictionHits = {};
  for (const c of champs) {
    if (c.champUserId) champCount[c.champUserId] = (champCount[c.champUserId] || 0) + 1;
    for (const uid of c.predictionResults?.correctUserIds || []) {
      predictionHits[uid] = (predictionHits[uid] || 0) + 1;
    }
  }

  // ---- デイリーミッション ----
  const daily = dailyClears(ds, { exByKey, nameOf }, year);

  // ---- 月間チャンプ ----
  const derbyChamps = monthlyChampions(ds, { exByKey, nameOf }, year);

  // ---- 部位レーダー：種目ごとの年間ベストを全員で比べた位置を、部位ごとに平均 ----
  const bestByEx = new Map(); // key -> Map(uid -> best)
  for (const p of posts) {
    if (!memberUids.has(p.uid) || p.value <= 0) continue;
    const bar = !!exByKey.get(p.exerciseKey)?.barbarian;
    if (!bestByEx.has(p.exerciseKey)) bestByEx.set(p.exerciseKey, new Map());
    const m = bestByEx.get(p.exerciseKey);
    const cur = m.get(p.uid);
    if (cur === undefined || (bar ? p.value < cur : p.value > cur)) m.set(p.uid, p.value);
  }
  const radarOf = (uid) => {
    const perAxis = {};
    for (const ax of RADAR_AXES) perAxis[ax.id] = [];
    for (const [key, m] of bestByEx) {
      if (!m.has(uid)) continue;
      const ex = exByKey.get(key);
      const bar = !!ex?.barbarian;
      // バーバリアン（短いほど良い）は符号を反転して「大きいほど良い」にそろえる
      const vals = [...m.values()].map((v) => (bar ? -v : v)).sort((a, b) => a - b);
      const pct = percentileRank(vals, bar ? -m.get(uid) : m.get(uid));
      if (pct === null) continue;
      for (const ax of RADAR_AXES) {
        if ((ex?.tags || []).some((t) => ax.tags.includes(t))) perAxis[ax.id].push({ name: ex?.name || key, pct });
      }
    }
    return RADAR_AXES.map((ax) => {
      const list = perAxis[ax.id];
      return {
        id: ax.id,
        label: ax.label,
        score: list.length ? Math.round(list.reduce((s, x) => s + x.pct, 0) / list.length) : null,
        exercises: list.length,
      };
    });
  };

  // ---- 夏のレイド（その日の指定種目へのチーム合計への貢献） ----
  const history = ds.dailyMission?.history || {};
  const raidTotals = {};
  let raidTeam = 0;
  for (let k = RAID_START_DATE_KEY; k <= RAID_END_DATE_KEY; k = shiftKey(k, 1)) {
    const key = history[k]?.exerciseKey || history[k]?.raidExerciseKey || null;
    for (const p of allPosts) {
      if (p.dateKey !== k) continue;
      if (key && p.exerciseKey !== key) continue;
      raidTotals[p.uid] = (raidTotals[p.uid] || 0) + p.value;
      raidTeam += p.value;
    }
  }

  // ---- 種目づくり・評価 ----
  const createdCount = {};
  for (const e of ds.exercises || []) {
    if (e.createdBy && String(e.createdAt || yearStr).startsWith(yearStr)) {
      createdCount[e.createdBy] = (createdCount[e.createdBy] || 0) + 1;
    }
  }
  const ratingsGiven = {};
  for (const list of Object.values(ds.ratingDetail || {})) {
    for (const r of list) ratingsGiven[r.uid] = (ratingsGiven[r.uid] || 0) + 1;
  }

  // ---- レーダーの偏差値化（本人指定 2026-12-21） ----
  // 自分の部位の平均を 50 とし、ばらつきの物差しはメンバー共通（全員の「自分の平均からのずれ」の標準偏差）。
  // 差の小さい人は控えめに、大きい人ははっきり出る。比べる軸が2つ未満の人はずれを測れないので null。
  const rawRadar = new Map(users.map((u) => [u.uid, radarOf(u.uid)]));
  const devs = [];
  for (const list of rawRadar.values()) {
    const v = list.map((r) => r.score).filter((x) => x !== null);
    if (v.length < 2) continue;
    const mu = v.reduce((a, b) => a + b, 0) / v.length;
    for (const x of v) devs.push(x - mu);
  }
  const radarSd = devs.length ? Math.sqrt(devs.reduce((a, d) => a + d * d, 0) / devs.length) : 0;
  const radarFor = (uid) => {
    const list = rawRadar.get(uid);
    const v = list.map((r) => r.score).filter((x) => x !== null);
    const mu = v.length >= 2 ? v.reduce((a, b) => a + b, 0) / v.length : null;
    return list.map(({ score, ...r }) => ({
      ...r,
      raw: score,
      score: score === null || mu === null ? null : radarSd > 0 ? Math.round(50 + (10 * (score - mu)) / radarSd) : 50,
    }));
  };

  const members = users.map((u) => {
    const uid = u.uid;
    const mine = posts.filter((p) => p.uid === uid);

    const monthly = Array.from({ length: 12 }, (_, i) =>
      mine.filter((p) => Number(p.dateKey.slice(5, 7)) === i + 1).length
    );
    const peakMonthIdx = monthly.indexOf(Math.max(...monthly));

    // 種目ごと
    const byEx = new Map();
    for (const p of mine.slice().sort((a, b) => a.t - b.t)) {
      const ex = exByKey.get(p.exerciseKey);
      if (!byEx.has(p.exerciseKey)) {
        byEx.set(p.exerciseKey, {
          key: p.exerciseKey,
          name: ex?.name || p.exerciseKey,
          unit: unitOf(ex?.name),
          barbarian: !!ex?.barbarian,
          posts: 0,
          total: 0,
          first: p.value,
          best: p.value,
        });
      }
      const e = byEx.get(p.exerciseKey);
      e.posts++;
      e.total += p.value;
      e.best = e.barbarian ? Math.min(e.best, p.value) : Math.max(e.best, p.value);
    }
    const exList = [...byEx.values()];
    const topExercise = exList.sort((a, b) => b.posts - a.posts || b.total - a.total)[0] || null;

    // 自己ベスト更新：種目ごとに、それまでの自分のベストを超えた回数（初回の投稿は数えない）
    const pb = personalBests(mine, exByKey);

    const likesGiven = posts.filter((p) => p.uid !== uid && p.likes?.includes(uid)).length;
    const commentsGiven = posts.reduce((s, p) => s + (p.comments || []).filter((c) => c.uid === uid && p.uid !== uid).length, 0);
    const commentsReceived = mine.reduce((s, p) => s + (p.comments || []).filter((c) => c.uid !== uid).length, 0);

    const hours = mine.map((p) => (new Date(p.t + 9 * 3600 * 1000).getUTCHours()));
    const night = hours.filter((h) => h >= 18 || h < 4).length;
    const morning = hours.filter((h) => h >= 4 && h < 11).length;

    return {
      uid,
      userName: u.userName,
      year,
      firstPostDate: mine.length ? mine.reduce((m, p) => (p.dateKey < m ? p.dateKey : m), '9999') : null,
      activity: {
        posts: postCount[uid],
        postsRank: rankOf(postCount, uid),
        activeDays: activeDays[uid],
        activeDaysRank: rankOf(activeDays, uid),
        longestStreak: streak[uid],
        longestStreakRank: rankOf(streak, uid),
        monthly,
        peakMonth: mine.length ? peakMonthIdx + 1 : null,
        timeOfDay: mine.length === 0 ? null : night > morning * 1.5 ? 'night' : morning > night * 1.5 ? 'morning' : 'mixed',
      },
      exercises: {
        kinds: exList.length,
        top: topExercise && {
          name: topExercise.name,
          unit: topExercise.unit,
          posts: topExercise.posts,
          total: topExercise.total,
          best: topExercise.best,
        },
        personalBests: {
          total: pb.total,
          rank: rankOf(prCount, uid),
          top: pb.top,
        },
      },
      radar: radarFor(uid),
      weekly: {
        monthlyChamps: derbyChamps.byUid[uid] || 0,
        monthsDecided: derbyChamps.months.length,
        champWeeks: champCount[uid] || 0,
        champWeeksRank: rankOf(champCount, uid),
        predictionHits: predictionHits[uid] || 0,
        confirmedWeeks: champs.length,
      },
      daily: {
        since: DAILY_START_DATE_KEY,
        clearDays: daily[u.userName]?.clearDays || 0,
        bestStreakInWeek: daily[u.userName]?.bestStreakInWeek || 0,
      },
      raid: {
        total: raidTotals[uid] || 0,
        teamTotal: raidTeam,
        sharePct: raidTeam > 0 ? Math.round(((raidTotals[uid] || 0) / raidTeam) * 100) : null,
      },
      social: {
        likesReceived: likesReceived[uid],
        likesReceivedRank: rankOf(likesReceived, uid),
        likesGiven,
        commentsGiven,
        commentsReceived,
        exercisesCreated: createdCount[uid] || 0,
        ratingsGiven: ratingsGiven[uid] || 0,
      },
      // ひとこと（称号と短い文）は Claude が数値だけを見て書いて埋める
      title: null,
      message: null,
    };
  });

  return {
    meta: {
      year,
      builtAt: new Date().toISOString(),
      exportedAt: ds.meta?.exportedAt || null,
      members: members.length,
      monthlyChampions: derbyChamps.months,
      radarSd: Math.round(radarSd * 10) / 10,
      notes: [
        'posts は posts_free（フリー＋週間チャレンジ）。ドロップセット（posts_dropset）は含まない',
        'デイリーは 7/27 開始。クリア判定はアプリと同じ目標回数の抽選で再現',
        'レイドは 8/9〜8/16 の指定種目への合計（履歴に種目が無い日は全種目で数える）',
        'ゲストは除外',
        '夏のレイド期間（8/9〜8/16）のレイド種目への投稿は、投稿数・月ごと・種目・自己ベスト・レーダーから外す（活動した日・最長連続・レイドの貢献には数える）',
        '自己ベスト更新は、種目ごとにそれまでの自分のベストを超えた投稿の回数（初回は数えない）',
        '月間チャンプは月が締まったダービーのみ数える（同点1位は両方に数える）',
        'レーダーの raw は、種目ごとの年間ベストのメンバー内の位置(0〜100)を部位ごとに平均した値。比べる相手がいない種目と全身タグは数えない',
        'レーダーの score は raw の偏差値：自分の部位の平均を50、物差しはメンバー共通のばらつき（radarSd）。自分の中での得意・苦手を表す',
      ],
    },
    members: members.sort((a, b) => b.activity.posts - a.activity.posts),
  };
}

// ---- CLI ------------------------------------------------------------------
function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const m = a.match(/^--([^=]+)=(.*)$/);
      return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true];
    })
  );
  const year = Number(args.year) || 2026;
  let datasetPath = args.dataset;
  if (!datasetPath) {
    const root = join(__dirname, 'exports');
    const date = args.date || readdirSync(root).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop();
    datasetPath = join(root, date, 'dataset.json');
  }
  if (!existsSync(datasetPath)) {
    console.error(`[year] dataset.json が見つかりません: ${datasetPath}（先に npm run export）`);
    process.exit(1);
  }
  const ds = JSON.parse(readFileSync(datasetPath, 'utf8'));
  const summary = buildYearSummary(ds, { year });
  const outPath = join(dirname(datasetPath), 'year-summary.json');
  writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`[year] ${summary.members.length}人分 → ${outPath}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
