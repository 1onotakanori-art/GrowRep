import { useEffect, useMemo, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useDropset } from '../../context/DropsetContext';
import { useMode } from '../../context/ModeContext';
import { useToast } from '../../context/ToastContext';
import {
  getPosts,
  toggleLike,
  addComment,
  deleteComment,
  deletePost,
  deletePosts,
  removeLikes,
  type LoadedPost,
} from '../../lib/posts';
import { buildFeedCards, type FeedCard } from '../../lib/feed-groups';
import { continuousKeysOf, continuousLabels } from '../../lib/continuous-set';
import { activeWeeklyKeysOf } from '../../lib/time-jst';
import { POSTS_PAGE_SIZE } from '../../lib/constants';
import { formatWeight } from '../../lib/dropset';
import { Skeleton, EmptyState, ExerciseIcon } from '../../components/ui';
import styles from './Feed.module.css';

function formatDate(ts: LoadedPost['timestamp']): string {
  if (!ts) return '投稿中…';
  try {
    return ts.toDate().toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function Feed() {
  const { user } = useAuth();
  const { freeExercises, weeklyChallenge } = useData();
  const { exercises: dropsetExercises } = useDropset();
  const { refreshToken } = useMode();
  const { toast } = useToast();
  const [posts, setPosts] = useState<LoadedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(POSTS_PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentText, setCommentText] = useState<Record<string, string>>({});

  const load = useCallback(
    async (lim: number) => {
      setLoading(true);
      try {
        const { posts: p, hasMore: hm } = await getPosts(lim);
        setPosts(p);
        setHasMore(hm);
      } catch {
        toast('投稿の読み込みに失敗しました', 'error');
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    load(limit);
  }, [load, limit, refreshToken]);

  async function onLike(post: LoadedPost) {
    if (!user) return;
    const liked = !!post.likes?.includes(user.uid);
    // 楽観的更新
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likes: liked
                ? (p.likes || []).filter((u) => u !== user.uid)
                : [...(p.likes || []), user.uid],
            }
          : p,
      ),
    );
    try {
      await toggleLike(post.id, user.uid, liked, post.kind);
    } catch {
      load(limit);
    }
  }

  async function onSubmitComment(post: LoadedPost) {
    if (!user) return;
    const text = (commentText[post.id] || '').trim();
    if (!text) return;
    if (text.length > 500) {
      toast('コメントは500文字以内で入力してください', 'error');
      return;
    }
    try {
      await addComment(post.id, user, text, post.kind);
      setCommentText((c) => ({ ...c, [post.id]: '' }));
      await load(limit);
      setOpenComments((o) => ({ ...o, [post.id]: true }));
    } catch {
      toast('コメントの送信に失敗しました', 'error');
    }
  }

  async function onDeleteComment(post: LoadedPost, index: number) {
    if (!confirm('このコメントを削除しますか？')) return;
    try {
      await deleteComment(post.id, index, post.kind);
      await load(limit);
    } catch {
      toast('削除に失敗しました', 'error');
    }
  }

  async function onDeletePost(post: LoadedPost) {
    if (!confirm('この投稿を削除しますか？')) return;
    try {
      await deletePost(post.id, post.kind);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      toast('投稿を削除しました', 'success');
    } catch {
      toast('削除に失敗しました', 'error');
    }
  }

  // 連続種目の1周は1枚にまとめて出す
  const cards = useMemo(() => {
    const keys = weeklyChallenge
      ? continuousKeysOf(
          activeWeeklyKeysOf(weeklyChallenge),
          freeExercises,
          weeklyChallenge.weekStart,
        )
      : [];
    const week =
      weeklyChallenge && keys.length > 0
        ? {
            keys,
            startMs: weeklyChallenge.weekStart.getTime(),
            endMs: weeklyChallenge.weekEnd.getTime(),
          }
        : null;
    return buildFeedCards(posts, week, hasMore);
  }, [posts, hasMore, weeklyChallenge, freeExercises]);

  async function onLikeSet(card: FeedCard) {
    if (!user) return;
    const mine = card.posts.filter((p) => p.likes?.includes(user.uid));
    if (mine.length === 0) return onLike(card.posts[0]);
    const ids = mine.map((p) => p.id);
    setPosts((prev) =>
      prev.map((p) =>
        ids.includes(p.id)
          ? { ...p, likes: (p.likes || []).filter((u) => u !== user.uid) }
          : p,
      ),
    );
    try {
      await removeLikes(ids, user.uid);
    } catch {
      load(limit);
    }
  }

  async function onDeleteSet(card: FeedCard) {
    if (!confirm(`この1周（${card.posts.length}種目）の投稿を削除しますか？`))
      return;
    try {
      const ids = card.posts.map((p) => p.id);
      await deletePosts(ids);
      setPosts((prev) => prev.filter((p) => !ids.includes(p.id)));
      toast('投稿を削除しました', 'success');
    } catch {
      toast('削除に失敗しました', 'error');
    }
  }

  if (loading && posts.length === 0) return <Skeleton count={4} />;
  if (posts.length === 0)
    return <EmptyState icon="fa-comments" message="まだ投稿がありません" />;

  return (
    <div className={styles.feed}>
      {cards.map((card) => {
        const post = card.posts[0];
        const isDropset = post.kind === 'dropset';
        const ex = isDropset
          ? dropsetExercises[post.exerciseType]
          : freeExercises[post.exerciseType];
        const isBarbarian =
          !isDropset && !!freeExercises[post.exerciseType]?.barbarian;
        const likedBy = new Set(card.posts.flatMap((p) => p.likes || []));
        const liked = !!(user && likedBy.has(user.uid));
        const likeCount = likedBy.size;
        const comments = card.posts.flatMap((p) =>
          (p.comments || []).map((c, index) => ({ c, index, post: p })),
        );
        const commentCount = comments.length;
        const setKeys = card.posts.map((p) => p.exerciseType);
        const labels = card.isSet
          ? continuousLabels(setKeys, freeExercises)
          : null;
        const mine = user?.uid === post.userId;
        return (
          <div key={post.id} className={styles.post}>
            <div className={styles.head}>
              <span className={styles.exIcon}>
                <ExerciseIcon icon={ex?.icon} />
              </span>
              <div className={styles.headMain}>
                <span className={styles.user}>{post.userName}</span>
                <span className={styles.date}>
                  {formatDate(post.timestamp)}
                </span>
              </div>
              {mine && (
                <button
                  className={styles.del}
                  onClick={() =>
                    card.isSet ? onDeleteSet(card) : onDeletePost(post)
                  }
                  aria-label="投稿を削除"
                >
                  <i className="fa-solid fa-trash" />
                </button>
              )}
            </div>

            {labels ? (
              <div className={styles.setBody}>
                <div className={styles.setHead}>
                  <span className={styles.exName}>{labels.title}</span>
                  <span className={styles.setCount}>
                    {card.posts.length}/{card.size}種目
                  </span>
                </div>
                <div className={styles.setGrid}>
                  {card.posts.map((p) => (
                    <div key={p.id} className={styles.setCell}>
                      <span className={styles.setLabel}>
                        {labels.short[p.exerciseType]}
                      </span>
                      <span className={styles.setValue}>
                        {p.value}
                        <span className={styles.unit}>
                          {freeExercises[p.exerciseType]?.barbarian ? '秒' : ''}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className={styles.body}>
                <span className={styles.exName}>
                  {ex?.name || post.exerciseType}
                </span>
                {isDropset ? (
                  <span className={styles.dsWrap}>
                    <span className={styles.value}>
                      {formatWeight(post.weight ?? 0)}
                      <span className={styles.unit}>kg</span>
                    </span>
                    <span className={styles.dsReps}>
                      {(post.reps || []).join('-')}
                      {post.cleared ? (
                        <span className={styles.dsCleared}>
                          <i className="fa-solid fa-circle-check" /> クリア
                        </span>
                      ) : (
                        <span className={styles.dsStalled}>停滞</span>
                      )}
                    </span>
                  </span>
                ) : (
                  <span className={styles.value}>
                    {post.value}
                    <span className={styles.unit}>
                      {isBarbarian ? '秒' : ''}
                    </span>
                  </span>
                )}
              </div>
            )}

            <div className={styles.actions}>
              <button
                className={liked ? styles.likedBtn : styles.actBtn}
                onClick={() => (card.isSet ? onLikeSet(card) : onLike(post))}
              >
                <i className={`fa-${liked ? 'solid' : 'regular'} fa-heart`} />
                {likeCount > 0 && <span>{likeCount}</span>}
              </button>
              <button
                className={styles.actBtn}
                onClick={() =>
                  setOpenComments((o) => ({ ...o, [post.id]: !o[post.id] }))
                }
              >
                <i className="fa-regular fa-comment" />
                {commentCount > 0 && <span>{commentCount}</span>}
              </button>
            </div>

            {openComments[post.id] && (
              <div className={styles.comments}>
                {comments.map(({ c, index, post: owner }, i) => {
                  const cmine = user?.uid === c.userId;
                  return (
                    <div key={i} className={styles.comment}>
                      <span className={styles.cUser}>
                        {c.userName ||
                          (c as { userEmail?: string }).userEmail ||
                          '名無し'}
                      </span>
                      <span className={styles.cText}>{c.text}</span>
                      {cmine && (
                        <button
                          className={styles.cDel}
                          onClick={() => onDeleteComment(owner, index)}
                          aria-label="コメント削除"
                        >
                          <i className="fa-solid fa-xmark" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className={styles.commentForm}>
                  <input
                    className="field"
                    placeholder="コメントを追加…"
                    value={commentText[post.id] || ''}
                    maxLength={500}
                    onChange={(e) =>
                      setCommentText((c) => ({
                        ...c,
                        [post.id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) =>
                      e.key === 'Enter' && onSubmitComment(post)
                    }
                  />
                  <button
                    className={styles.sendBtn}
                    onClick={() => onSubmitComment(post)}
                    aria-label="送信"
                  >
                    <i className="fa-solid fa-paper-plane" />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      {hasMore && (
        <button
          className={styles.more}
          onClick={() => setLimit((l) => l + POSTS_PAGE_SIZE)}
        >
          もっと見る
        </button>
      )}
    </div>
  );
}
