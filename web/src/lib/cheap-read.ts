// =====================================================================
// Firestore の読み取り件数を抑えて、投稿をまとめて読む
//
// 無料枠は1日5万件で、全員ぶんの合計。使い切ると、画面は端末の控えで普通に見えるのに、
// 必ずサーバーを読むガチャとアイテムだけが失敗する。全投稿を読む画面を開くたびに
// 件数ぶん減るので、端末の控えを使い、サーバーからは増えたぶんと件数だけを読む。
//
// 控えを使ってよいのは、次の2つがそろったときだけ。
//   1. 目印（mark）がある = その時刻までの投稿を、一度サーバーから全部読んだ
//      （目印が無い端末は、回数の合計もサーバーと突き合わせて、合えば目印を付ける）
//   2. 控えの件数が、サーバーの件数と同じ = 控えのあとで消された投稿が無い
// 投稿の回数はあとから変わらない（変わるのは、いいねとコメントだけ）ので、これで中身もそろう。
// 件数が合わなければ、最近のぶんを読み直して消えた投稿を控えからも外し、それでも合わなければ全部読む。
// =====================================================================

/** 目印からさかのぼって読む長さ。1つめは、サーバーの時刻が前後しても取りこぼさないためのぶん */
const DAY_MS = 24 * 60 * 60 * 1000;
export const LOOK_BACK_MS = [10 * 60 * 1000, DAY_MS, 10 * DAY_MS];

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
  /**
   * 目印が無い端末（この読み方になる前から使っている端末）の控えが、件数だけでなく中身も
   * サーバーと合うか。合えば、全部は読み直さずに目印を付けられる。無ければ全部読む。
   */
  sameAsServer?: (rows: T[]) => Promise<boolean>;
}

/** 目印が無いときに、控えのいちばん新しい投稿から始める。確かめる手段が無ければ null */
async function guessMark<T>(src: CheapSource<T>): Promise<number | null> {
  if (!src.sameAsServer) return null;
  const snap = await src.cached().catch(() => null);
  return snap && snap.saved > 0 ? snap.newest : null;
}

export async function readCheaply<T>(src: CheapSource<T>): Promise<T[]> {
  const known = src.getMark();
  const mark = known ?? (await guessMark(src));
  if (mark !== null) {
    try {
      const n = await src.count();
      // 件数が合わないのは、たいてい最近の投稿が消されたとき。読む範囲を少しずつ広げる
      for (const back of src.pullSince ? LOOK_BACK_MS : [0]) {
        await src.pullSince?.(mark - back);
        const snap = await src.cached();
        if (snap.saved === n && (known !== null || (await src.sameAsServer?.(snap.rows)))) {
          src.setMark(Math.max(mark, snap.newest));
          return snap.rows;
        }
      }
    } catch (e) {
      // 通信の途切れや上限切れ。全部読み直しても通らないか、読む件数を余計に使うだけなので控えで見せる
      console.warn('[投稿] サーバーと突き合わせられませんでした（端末の控えで続けます）:', e);
      const snap = await src.cached().catch(() => null);
      if (snap && snap.saved > 0) return snap.rows;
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
