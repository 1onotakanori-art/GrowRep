// 成長ログ用に、自分の投稿（posts_free + posts_dropset）だけを読む。
// 集計は activity-log.ts の純粋関数で行う。
import { collection, getDocs, query, where, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { readAllPosts } from './cheap-posts';
import { DROPSET_POSTS } from './dropset-engine';
import type { ActivityEntry } from './activity-log';

async function readMine(
  col: string,
  uid: string,
  kind: ActivityEntry['kind'],
): Promise<ActivityEntry[]> {
  const snap = await getDocs(query(collection(db, col), where('userId', '==', uid)));
  return snap.docs.map((d) => toEntry(d.data(), kind));
}

function toEntry(
  data: { exerciseType?: string; timestamp?: Timestamp | null },
  kind: ActivityEntry['kind'],
): ActivityEntry {
  return {
    t: data.timestamp?.toMillis?.() ?? 0,
    exerciseType: data.exerciseType ?? '',
    kind,
  };
}

/** 自分の全投稿を集計用の形で返す。ドロップセット側の失敗では全体を落とさない。 */
export async function loadMyActivity(uid: string): Promise<ActivityEntry[]> {
  const [free, dropset] = await Promise.all([
    readAllPosts().then((posts) =>
      posts.filter((p) => p.userId === uid).map((p) => toEntry(p, 'free')),
    ),
    readMine(DROPSET_POSTS, uid, 'dropset').catch((e) => {
      console.warn('[成長ログ] ドロップセットの投稿を取得できませんでした:', e);
      return [] as ActivityEntry[];
    }),
  ]);
  return [...free, ...dropset];
}
