// posts_free を cheap-read.ts のやり方で読むための、Firestore とのつなぎ。
import {
  Timestamp,
  collection,
  getAggregateFromServer,
  getCountFromServer,
  getDocs,
  getDocsFromCache,
  query,
  sum,
  where,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import { readCheaply, storedMark, type CheapSnap } from './cheap-read';
import type { Post } from './types';

const posts = () => collection(db, 'posts_free');
const keyOf = (name: string) => `growrep_posts_${db.app.options.projectId}_${name}`;

function toSnap(snap: QuerySnapshot): CheapSnap<Post> {
  const saved = snap.docs.filter((d) => !d.metadata.hasPendingWrites);
  return {
    rows: snap.docs.map((d) => ({ ...(d.data() as Post), id: d.id })),
    saved: saved.length,
    newest: saved.reduce(
      (max, d) => Math.max(max, (d.data() as Post).timestamp?.toMillis?.() || 0),
      0,
    ),
    fromCache: snap.metadata.fromCache,
  };
}

const reader = (name: string, q: () => Query) => ({
  ...storedMark(keyOf(name)),
  full: async () => toSnap(await getDocs(q())),
  cached: async () => toSnap(await getDocsFromCache(q())),
  count: async () => (await getCountFromServer(q())).data().count,
});

/** 同時に2か所から呼ばれても、読むのは1回にする */
let reading: Promise<Post[]> | null = null;

/** 全投稿。 */
export function readAllPosts(): Promise<Post[]> {
  reading ??= readCheaply<Post>({
    ...reader('all', posts),
    pullSince: (since) =>
      getDocs(query(posts(), where('timestamp', '>=', Timestamp.fromMillis(Math.max(0, since))))),
    sameAsServer: async (rows) => {
      const total = (await getAggregateFromServer(posts(), { v: sum('value') })).data().v;
      const mine = rows.reduce((s, p) => s + (typeof p.value === 'number' ? p.value : 0), 0);
      return Math.abs(total - mine) < 0.001;
    },
  }).finally(() => {
    reading = null;
  });
  return reading;
}

const between = (start: Date, end: Date) =>
  query(
    posts(),
    where('timestamp', '>=', Timestamp.fromDate(start)),
    where('timestamp', '<', Timestamp.fromDate(end)),
  );

/** もう増えない範囲（昨日までなど）の投稿。start 以上 end 未満。 */
export function readClosedPosts(start: Date, end: Date): Promise<Post[]> {
  return readCheaply<Post>(
    reader(`${start.getTime()}_${end.getTime()}`, () => between(start, end)),
  );
}

/** その範囲の投稿の件数（サーバー）。1000件につき1件ぶんで済む。 */
export async function countPosts(start: Date, end: Date): Promise<number> {
  return (await getCountFromServer(between(start, end))).data().count;
}
