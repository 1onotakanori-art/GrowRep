// =====================================================================
// Firestore の読み取り件数を抑えて、投稿をまとめて読む
//
// 無料枠は1日5万件で、全員ぶんの合計。使い切ると、画面は端末の控えで普通に見えるのに、
// 必ずサーバーを読むガチャとアイテムだけが失敗する。全投稿を読む画面を開くたびに
// 件数ぶん減るので、端末の控えを使い、サーバーからは増えたぶんと件数だけを読む。
//
// 控えを使ってよいのは、次の2つがそろったときだけ。
//   1. 目印（mark）がある = その時刻までの投稿を、一度サーバーから全部読んだ
//   2. 控えの件数が、サーバーの件数と同じ = 控えのあとで消された投稿が無い
// 投稿の回数はあとから変わらない（変わるのは、いいねとコメントだけ）ので、これで中身もそろう。
// どちらかが欠けたら全部読み直す。
// =====================================================================

/** サーバーの時刻が前後しても取りこぼさないよう、目印より少し前から読む */
const OVERLAP_MS = 10 * 60 * 1000;

export interface CheapSnap<T> {
  rows: T[];
  /** サーバーに保存済みの件数（送信待ちを除く） */
  saved: number;
  /** 保存済みのうち、いちばん新しい時刻（無ければ 0） */
  newest: number;
  /** サーバーにつながらず、控えだけで返ってきたか */
  fromCache: boolean;
}

export interface CheapSource<T> {
  getMark: () => number | null;
  setMark: (mark: number) => void;
  /** 全部をサーバーから読む（つながらなければ控えが返る） */
  full: () => Promise<CheapSnap<T>>;
  cached: () => Promise<CheapSnap<T>>;
  /** サーバーの件数。1000件につき1件ぶんで済む */
  count: () => Promise<number>;
  /** 増えたぶんを控えに取り込む。もう増えない範囲（昨日までなど）なら要らない */
  pullSince?: (since: number) => Promise<unknown>;
}

export async function readCheaply<T>(src: CheapSource<T>): Promise<T[]> {
  const mark = src.getMark();
  if (mark !== null) {
    try {
      const [n] = await Promise.all([src.count(), src.pullSince?.(mark - OVERLAP_MS)]);
      const snap = await src.cached();
      if (snap.saved === n) {
        src.setMark(Math.max(mark, snap.newest));
        return snap.rows;
      }
    } catch (e) {
      console.warn('[投稿] 控えと突き合わせられませんでした（全部読み直します）:', e);
    }
  }
  const snap = await src.full();
  if (!snap.fromCache) src.setMark(snap.newest);
  return snap.rows;
}

/** 目印を端末に残す。残せない端末では、毎回全部読むだけ。 */
export function storedMark(key: string): Pick<CheapSource<unknown>, 'getMark' | 'setMark'> {
  return {
    getMark: () => {
      try {
        const v = localStorage.getItem(key);
        return v === null || !Number.isFinite(Number(v)) ? null : Number(v);
      } catch {
        return null;
      }
    },
    setMark: (mark) => {
      try {
        localStorage.setItem(key, String(mark));
      } catch {
        // 残せなくても表示はできる
      }
    },
  };
}
