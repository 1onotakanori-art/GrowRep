// =====================================================================
// 終わったレイドの記録を、1つのデータにまとめて読む
//
// 結果を見るたびに投稿を1件ずつ読むと、初めて開く端末では期間中の全件ぶん減る。
// 終わった後はもう増えないので、最初に開いた端末が参加者ごとにまとめて保存し、
// 次からは、どの端末もそれを読む（全員ぶんで1件）。
//
// まとめるのは点ではなく、計算のもとになる記録（時刻・種目・回数）。点や体力はいつもの
// 計算を通すので、投稿から出した数字と必ず同じになる。
// まとめを使ってよいのは、件数がサーバーの投稿と同じときだけ。終わった後に消された投稿が
// あれば件数が合わなくなり、読み直してまとめも作り直す。
// =====================================================================
import type { FreeRaidPost } from './free-raid';

/** 保存する形。Firestore は配列の入れ子を持てないので、1人ぶんを1つの文字列にする */
export interface RaidResultDoc {
  version: 1;
  /** 種目の名前。1件ごとには番号だけを持つ */
  exercises: string[];
  /** uid → [全体での順番, 時刻, 種目の番号, 回数][] */
  members: Record<string, string>;
}

/** 1つのデータは 1MiB まで。届きそうなら保存しない（いつもの読み方のまま） */
const MAX_LENGTH = 900_000;

export function packRaidPosts(posts: FreeRaidPost[]): RaidResultDoc | null {
  const exercises = [...new Set(posts.map((p) => p.exerciseType))];
  if (!exercises.every((e) => typeof e === 'string')) return null;
  const rows: Record<string, number[][]> = {};
  posts.forEach((p, i) => {
    (rows[p.userId] = rows[p.userId] || []).push([
      i,
      p.date.getTime(),
      exercises.indexOf(p.exerciseType),
      p.value,
    ]);
  });
  const members = Object.fromEntries(
    Object.entries(rows).map(([uid, r]) => [uid, JSON.stringify(r)]),
  );
  const packed: RaidResultDoc = { version: 1, exercises, members };
  return JSON.stringify(packed).length > MAX_LENGTH ? null : packed;
}

/** まとめを投稿の並びに戻す。少しでも読めない所があれば null（使わない）。 */
export function unpackRaidPosts(raw: unknown): FreeRaidPost[] | null {
  const doc = raw as Partial<RaidResultDoc> | null | undefined;
  if (doc?.version !== 1 || !Array.isArray(doc.exercises) || !doc.members) return null;
  const { exercises, members } = doc;
  const out: FreeRaidPost[] = [];
  let n = 0;
  try {
    for (const [userId, text] of Object.entries(members)) {
      for (const row of JSON.parse(text) as unknown[]) {
        if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite)) return null;
        const [order, at, type, value] = row as number[];
        // 同じ時刻の投稿の前後も、元の並びのままにする
        if (exercises[type] === undefined || !Number.isInteger(order) || out[order]) return null;
        out[order] = { userId, exerciseType: exercises[type], value, date: new Date(at) };
        n += 1;
      }
    }
  } catch {
    return null;
  }
  return out.length === n ? out : null;
}

export interface RaidResultSource {
  /** 保存したまとめ（無ければ undefined） */
  saved: () => Promise<unknown>;
  /** 期間中の投稿の件数（サーバー） */
  count: () => Promise<number>;
  /** 期間中の投稿を、いつもの読み方で読む */
  posts: () => Promise<FreeRaidPost[]>;
  save: (packed: RaidResultDoc) => Promise<unknown>;
}

/** 終わったレイドの投稿。まとめが使えればそれを、だめなら投稿を読んでまとめを作る。 */
export async function readRaidResult(src: RaidResultSource): Promise<FreeRaidPost[]> {
  const [raw, count] = await Promise.all([
    src.saved().catch(() => undefined),
    src.count().catch(() => null),
  ]);
  const saved = unpackRaidPosts(raw);
  // 件数を確かめられない（圏外や上限切れ）ときは、まとめがあればそれで見せる
  if (saved && (count === null || saved.length === count)) return saved;
  const posts = await src.posts();
  // 手元の控えだけで返ってきた、古いかもしれない並びは保存しない。
  // 同時に何台かが保存しても中身は同じなので、後のもので上書きされてよい
  const packed = posts.length === count ? packRaidPosts(posts) : null;
  if (packed) {
    src.save(packed).catch((e) => {
      console.warn('[年末年始レイド] 結果のまとめを保存できませんでした（次に開いた時にまた作ります）:', e);
    });
  }
  return posts;
}
