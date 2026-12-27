/**
 * 年末年始レイドの設定（個人倍率・体力）を Firestore に書き込む
 * --------------------------------------------------------------
 * 書き込み先は settings_free/free_raid。アプリ（web/src/lib/free-raid.ts）が
 * これを読んで、1回あたりのポイント（種目倍率 × 個人倍率）を決める。
 * メンバーの名前と倍率はリポジトリに置かず、exports/（gitignore）の JSON から読む。
 *
 * 使い方:
 *   node set-free-raid.js --file=exports/free-raid.json            # 確認だけ（書き込まない）
 *   node set-free-raid.js --file=exports/free-raid.json --apply    # 書き込む
 *
 * JSON の形（members のキーは表示名。載せない人は全種目 1.0 倍）:
 *   { "goal": 10000,
 *     "regen": [ { "from": "2026-12-26T07:00:00+09:00", "perHour": 5 } ],
 *     "members": { "名前": { "pushup": 0.9, "dips": 1, "pullup": 1, "kneeroll": 1.2, "squat": 0.8 } } }
 *
 * perHour は基準の速さ。FREE_RAID_STAGE_FROM からは、ボスの姿ごとに 1・1.6・2・2.4・3 倍が掛かる（web/src/lib/free-raid.ts）。
 * 早く終わりそう・間に合いそうにないときは、基準を上げ下げする。
 * 後半の超回復を速くするときは、regen に「いつから・1時間に何pt」を1行足して流し直す。
 * 過ぎた時刻の行を変えると、これまでの体力の計算が変わってしまうので止める。
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KEY_PATH = join(__dirname, 'serviceAccountKey.json');
const DOC = 'free_raid';
export const SLOTS = {
  pushup: ['プッシュアップ(レイド)', 'プッシュアップ'],
  dips: ['ディップス(レイド)', 'ディップス①'],
  pullup: ['懸垂(レイド)', '懸垂'],
  kneeroll: ['膝コロ(レイド)', '膝コロ'],
  squat: ['スクワット(レイド)', 'スクワット'],
};

const normalize = (s) => (s || '').replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, '');

/**
 * 入力とユーザー一覧・種目一覧から、書き込む中身を組み立てる。
 * 名前が見つからない・同名が複数いる・倍率が抜けている、は全部エラーにして止める。
 */
export function buildFreeRaidDoc(input, users, exercises) {
  const errors = [];
  const personal = {};
  for (const [name, row] of Object.entries(input.members || {})) {
    const hits = users.filter((u) => u.userName === name && !u.isGuest);
    if (hits.length !== 1) {
      errors.push(`「${name}」に当たるユーザーが${hits.length}人います`);
      continue;
    }
    const mine = {};
    for (const slot of Object.keys(SLOTS)) {
      const m = row[slot];
      if (typeof m !== 'number' || m < 0.5 || m > 2) errors.push(`「${name}」の ${slot} の倍率が不正です: ${m}`);
      else mine[slot] = m;
    }
    personal[hits[0].id] = mine;
  }

  const keys = {};
  for (const [slot, names] of Object.entries(SLOTS)) {
    for (const name of names) {
      const found = Object.keys(exercises)
        .filter((k) => !exercises[k].barbarian && normalize(exercises[k].name) === normalize(name))
        .sort();
      if (found.length > 1) errors.push(`種目「${name}」が${found.length}件登録されています: ${found.join(', ')}`);
      if (found.length > 0) {
        keys[slot] = found[0];
        break;
      }
    }
    if (!keys[slot]) errors.push(`${slot} に当たる種目がありません（${names.join(' / ')}）`);
  }

  const goal = input.goal;
  if (!Number.isInteger(goal) || goal < 1 || goal > 1000000) errors.push(`goal が不正です: ${goal}`);

  const regen = [];
  for (const { from, perHour } of input.regen || []) {
    // 時差の書き忘れでずれないよう、日本時間の書き方だけを受け付ける
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(from) || Number.isNaN(Date.parse(from))) {
      errors.push(`regen の from が不正です: ${from}`);
    } else if (typeof perHour !== 'number' || !(perHour >= 0 && perHour <= 1000)) {
      errors.push(`regen の perHour が不正です: ${perHour}`);
    } else regen.push({ from, perHour });
  }
  regen.sort((a, b) => Date.parse(a.from) - Date.parse(b.from));
  return { doc: { goal, regen, exercises: keys, personal }, errors };
}

/** 開始後に、もう過ぎた時刻の超回復を変えようとしていないか。 */
export function regenHistoryChanged(current, next, now) {
  const started = Date.parse('2026-12-26T07:00:00+09:00');
  if (now < started) return false;
  const pastOf = (steps) => JSON.stringify(
    (steps || []).filter((s) => Date.parse(s.from) <= now).map((s) => [Date.parse(s.from), s.perHour])
  );
  return pastOf(current) !== pastOf(next);
}

async function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const m = a.match(/^--([^=]+)=(.*)$/);
      return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true];
    })
  );
  const file = typeof args.file === 'string' ? resolve(args.file) : null;
  if (!file || !existsSync(file) || !existsSync(KEY_PATH)) {
    console.error('[free-raid] --file=<json> と serviceAccountKey.json が必要です');
    process.exit(1);
  }
  const input = JSON.parse(readFileSync(file, 'utf8'));
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(readFileSync(KEY_PATH, 'utf8'))) });
  const db = getFirestore();
  const [usersSnap, exSnap, currentSnap] = await Promise.all([
    db.collection('users').get(),
    db.collection('settings_free').doc('exercises').get(),
    db.collection('settings_free').doc(DOC).get(),
  ]);
  const users = usersSnap.docs.map((d) => ({ id: d.id, userName: d.data().userName, isGuest: !!d.data().isGuest }));
  const exercises = exSnap.data()?.exercises || {};
  const { doc, errors } = buildFreeRaidDoc(input, users, exercises);

  if (currentSnap.exists && regenHistoryChanged(currentSnap.data().regen, doc.regen, Date.now())) {
    errors.push('過ぎた時刻の超回復が、今の設定と違います。前の行は残し、これからの時刻で行を足してください');
  }

  console.log(`[free-raid] 体力 ${doc.goal}pt`);
  doc.regen.forEach((s) => console.log(`  超回復 ${s.from} から 1時間に ${s.perHour}pt`));
  for (const [slot, key] of Object.entries(doc.exercises)) console.log(`  ${slot}: ${exercises[key].name} (${key})`);
  const nameOf = Object.fromEntries(users.map((u) => [u.id, u.userName]));
  for (const [uid, row] of Object.entries(doc.personal)) console.log(`  ${nameOf[uid]}: ${JSON.stringify(row)}`);
  if (errors.length > 0) {
    errors.forEach((e) => console.error(`[free-raid] ${e}`));
    process.exit(1);
  }
  if (!args.apply) {
    console.log('[free-raid] 確認だけです。書き込むには --apply を付けてください');
    return;
  }
  // 前の設定を残さず、この内容だけにする
  await db.collection('settings_free').doc(DOC).set({ ...doc, updatedAt: FieldValue.serverTimestamp() });
  console.log(`[free-raid] settings_free/${DOC} に書き込みました`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
