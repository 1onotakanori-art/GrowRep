/**
 * 年間の振り返りをアプリへ配信（publish）
 * --------------------------------------------------------------
 * year-summary.js が出した year-summary.json を読み、投稿のあるメンバーだけを
 * Firestore の year_summaries/<年> に書き込む。アプリの「年間の振り返り」ページが
 * これを読んで、1人1枚のカードを描く（描画は web/src/lib/year-card-svg.ts）。
 * 書き込みはサービスアカウント（admin SDK）のみ。クライアントは読み取り専用。
 *
 * 使い方:
 *   node publish-year.js                     # exports 内の最新日付の year-summary.json
 *   node publish-year.js --date=2026-12-31   # 日付指定
 *   node publish-year.js --dry-run           # 書き込まずに中身だけ確認
 *
 * 前提: 先に npm run export → node year-summary.js を済ませること。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const KEY_PATH = join(__dirname, 'serviceAccountKey.json');
const EXPORTS_DIR = join(__dirname, 'exports');

/** カード下に出す対象期間（アプリの公開日〜年末） */
const PERIOD_LABEL = { 2026: '2026.1.24 – 12.31' };

/** 配信するドキュメント。投稿のない人（登録だけの人）は出さない */
export function buildYearDoc(summary, exportDate) {
  const year = summary.meta?.year;
  return {
    year,
    exportDate,
    periodLabel: PERIOD_LABEL[year] || `${year}.1.1 – 12.31`,
    members: (summary.members || []).filter((m) => (m.activity?.posts || 0) > 0),
  };
}

async function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
      const m = a.match(/^--([^=]+)=(.*)$/);
      return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true];
    })
  );
  const date =
    args.date ||
    readdirSync(EXPORTS_DIR)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .pop();
  const summaryPath = join(EXPORTS_DIR, date, 'year-summary.json');
  if (!existsSync(summaryPath)) {
    console.error(`[publish-year] year-summary.json が見つかりません: ${summaryPath}（先に node year-summary.js）`);
    process.exit(1);
  }
  const docData = buildYearDoc(JSON.parse(readFileSync(summaryPath, 'utf8')), date);
  const kb = (Buffer.byteLength(JSON.stringify(docData)) / 1024).toFixed(0);
  console.log(
    `[publish-year] year_summaries/${docData.year}: ${docData.members.length}人（${docData.members.map((m) => m.userName).join('、')}）約${kb}KB`
  );
  if (args['dry-run']) {
    console.log('[publish-year] --dry-run のため書き込みません');
    return;
  }
  if (!existsSync(KEY_PATH)) {
    console.error(`[publish-year] サービスアカウント鍵が見つかりません: ${KEY_PATH}`);
    process.exit(1);
  }
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(readFileSync(KEY_PATH, 'utf8'))) });
  await getFirestore()
    .collection('year_summaries')
    .doc(String(docData.year))
    .set({ ...docData, publishedAt: FieldValue.serverTimestamp() });
  console.log(`[publish-year] 完了 → アプリの「${docData.year}年の振り返り」に反映されます`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
