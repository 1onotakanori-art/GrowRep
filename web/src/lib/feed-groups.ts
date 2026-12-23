// フィードの投稿を、連続種目の1周ごとに1枚へまとめる純粋関数。
// まとめるだけで投稿そのもの（いいね・コメント・削除の単位）は変えない。
import { groupSetPosts, type SetItem } from './continuous-set';
import type { LoadedPost } from './posts';

export interface FeedCard {
  /** 先頭の投稿ID */
  id: string;
  /** この1枚に入る投稿。1件なら通常の投稿 */
  posts: LoadedPost[];
  /** 連続種目の1周なら true（1種目しか無い途中の周も含む） */
  isSet: boolean;
  /** その周の全種目数 */
  size: number;
}

interface FeedItem extends SetItem {
  post: LoadedPost;
}

/**
 * 新しい順の投稿をカードにする。setId のある投稿は必ずまとめる。
 * setId の無い投稿は、今週の連続種目（week）に限り10分以内をまとめる。
 * hasMore のとき、読み込みの切れ目で途中になったかもしれない最後の1周は出さない。
 */
export function buildFeedCards(
  posts: LoadedPost[],
  week: { keys: string[]; startMs: number; endMs: number } | null,
  hasMore = false,
): FeedCard[] {
  const items: FeedItem[] = [];
  posts.forEach((post) => {
    if (post.kind !== 'free' || !(Number(post.value) > 0)) return;
    const at = post.timestamp?.toMillis?.();
    const inWeek =
      !!week &&
      at !== undefined &&
      at >= week.startMs &&
      at < week.endMs &&
      week.keys.includes(post.exerciseType);
    if (!post.setId && !inWeek) return;
    items.push({
      userId: post.userId,
      exerciseType: post.exerciseType,
      value: Number(post.value),
      // 反映待ちの投稿は最新として扱う
      at: at ?? Number.MAX_SAFE_INTEGER,
      setId: post.setId,
      post,
    });
  });
  const keys = [...new Set(items.map((i) => i.exerciseType))];
  // 1枚の中は週の種目の並び順。今週の種目でなければキー順（＝種目を作った順）
  const orderOf = (key: string) => {
    const i = week ? week.keys.indexOf(key) : -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const cardOf = new Map<string, FeedCard>();
  groupSetPosts(items, keys).forEach((g) => {
    const list = g.items
      .map((i) => i.post)
      .sort(
        (a, b) =>
          orderOf(a.exerciseType) - orderOf(b.exerciseType) ||
          a.exerciseType.localeCompare(b.exerciseType),
      );
    const card: FeedCard = {
      id: list[0].id,
      posts: list,
      isSet: true,
      size: Math.max(list[0].setSize || week?.keys.length || 0, list.length),
    };
    list.forEach((p) => cardOf.set(p.id, card));
  });

  const out: FeedCard[] = [];
  const seen = new Set<FeedCard>();
  posts.forEach((post) => {
    const card = cardOf.get(post.id);
    if (!card) {
      out.push({ id: post.id, posts: [post], isSet: false, size: 1 });
      return;
    }
    if (seen.has(card)) return;
    seen.add(card);
    out.push(card);
  });

  if (hasMore && out.length > 1 && posts.length > 0) {
    const tail = cardOf.get(posts[posts.length - 1].id);
    if (tail && tail.posts.length < tail.size)
      return out.filter((c) => c !== tail);
  }
  return out;
}
