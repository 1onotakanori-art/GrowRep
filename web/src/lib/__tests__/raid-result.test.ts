import { describe, it, expect } from 'vitest';
import { readCheaply, type CheapSnap } from '../cheap-read';
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  resolveFreeRaidExercises,
  type FreeRaidPost,
} from '../free-raid';
import { buildRecap } from '../raid-recap';
import { packRaidPosts, readRaidResult, unpackRaidPosts } from '../raid-result';
import type { FreeExerciseMap, UserData } from '../types';

const ms = (s: string) => Date.parse(`${s}+09:00`);
const START = ms('2026-12-26T07:10:00');
const USERS = {
  a: { userName: 'りんご' },
  b: { userName: 'みかん' },
  c: { userName: 'ぶどう' },
} as unknown as Record<string, UserData>;
const EXERCISES = Object.fromEntries(
  FREE_RAID_SLOTS.map((s) => [
    s.id,
    { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
  ]),
) as FreeExerciseMap;

/** 4件に1件は前の記録と同じ時刻。レイドの種目でない記録と、0回の記録も混ぜる */
const POSTS: FreeRaidPost[] = Array.from({ length: 300 }, (_, i) => ({
  userId: 'abc'[i % 3],
  exerciseType: i % 11 === 0 ? 'plank' : FREE_RAID_SLOTS[i % 5].id,
  value: i % 50 === 7 ? 0 : 20.5 + ((i * 17) % 60),
  date: new Date(START + Math.floor(i - (i % 4 === 1 ? 1 : 0)) * 45 * 60000),
}));

const stateOf = (posts: FreeRaidPost[]) => {
  const config = defaultFreeRaidConfig();
  return buildFreeRaidState({
    dateKey: '2027-01-04',
    userId: 'a',
    config,
    exercises: resolveFreeRaidExercises(EXERCISES, config),
    posts,
    usersMap: USERS,
    now: new Date(ms('2027-01-05T00:00:00')),
  });
};

/** 読み取りの件数を数える、にせのサーバー */
function fakeServer(initial: FreeRaidPost[]) {
  const server = { posts: [...initial], doc: undefined as unknown, writes: 0, failWrite: false };
  /** 端末1台。known は、昨日までのぶんを一度読んであるか */
  const device = () => {
    const local = { mark: null as number | null, rows: [] as FreeRaidPost[], offline: false };
    const d = { reads: 0, local, open: async () => [] as FreeRaidPost[], openOld: async () => [] as FreeRaidPost[] };
    const snap = (rows: FreeRaidPost[], fromCache: boolean): CheapSnap<FreeRaidPost> => ({
      rows,
      saved: rows.length,
      newest: Math.max(0, ...rows.map((p) => p.date.getTime())),
      fromCache,
    });
    const online = () => {
      if (local.offline) throw new Error('offline');
    };
    const count = async () => {
      online();
      d.reads += Math.max(1, Math.ceil(server.posts.length / 1000));
      return server.posts.length;
    };
    const old = () =>
      readCheaply<FreeRaidPost>({
        getMark: () => local.mark,
        setMark: (m) => (local.mark = m),
        full: async () => {
          if (local.offline) return snap(local.rows, true);
          d.reads += server.posts.length;
          local.rows = [...server.posts];
          return snap(local.rows, false);
        },
        cached: async () => snap(local.rows, true),
        count,
      });
    d.openOld = old;
    d.open = () =>
      readRaidResult({
        saved: async () => {
          online();
          d.reads += 1;
          return structuredClone(server.doc);
        },
        count,
        posts: old,
        save: async (packed) => {
          if (server.failWrite) throw new Error('quota');
          server.writes += 1;
          server.doc = structuredClone(packed);
        },
      });
    return d;
  };
  return { server, device };
}

describe('終わったレイドの記録のまとめ', () => {
  it('まとめから出した数字は、投稿から出した数字とすべて同じになる', () => {
    const back = unpackRaidPosts(JSON.parse(JSON.stringify(packRaidPosts(POSTS))));
    expect(back).toEqual(POSTS);
    const fromPosts = stateOf(POSTS);
    const fromResult = stateOf(back as FreeRaidPost[]);
    expect(fromResult).toEqual(fromPosts);
    expect(buildRecap(fromResult)).toEqual(buildRecap(fromPosts));
    expect(fromPosts.members.length).toBe(3);
  });

  it('参加者1人につき1つの、Firestore に置ける形になる', () => {
    const packed = packRaidPosts(POSTS);
    expect(Object.keys(packed?.members ?? {})).toEqual(['a', 'b', 'c']);
    Object.values(packed?.members ?? {}).forEach((v) => expect(typeof v).toBe('string'));
  });

  it('最初の1台だけが投稿を読み、次の端末からは2件で済む', async () => {
    const { server, device } = fakeServer(POSTS);
    const first = device();
    expect(await first.open()).toEqual(POSTS);
    expect(first.reads).toBe(POSTS.length + 2);
    expect(server.writes).toBe(1);
    for (const d of [device(), device(), first]) {
      d.reads = 0;
      expect(await d.open()).toEqual(POSTS);
      expect(d.reads).toBe(2);
    }
    expect(server.writes).toBe(1);
  });

  it('同時に開いても、同じまとめになる', async () => {
    const { server, device } = fakeServer(POSTS);
    await Promise.all([device().open(), device().open(), device().open()]);
    expect(unpackRaidPosts(server.doc)).toEqual(POSTS);
  });

  it('終わった後に投稿が消されたら、まとめを作り直す', async () => {
    const { server, device } = fakeServer(POSTS);
    await device().open();
    server.posts.splice(40, 1);
    expect(await device().open()).toEqual(server.posts);
    const next = device();
    expect(await next.open()).toEqual(server.posts);
    expect(next.reads).toBe(2);
  });

  it('サーバーとそろっていない端末は、まとめを書かない', async () => {
    const { server, device } = fakeServer(POSTS);
    const stale = device();
    stale.local.rows = POSTS.slice(0, 200);
    stale.local.offline = true;
    expect(await stale.open()).toEqual(POSTS.slice(0, 200));
    expect(server.writes).toBe(0);
  });

  it('保存できなくても、結果は見られる', async () => {
    const { server, device } = fakeServer(POSTS);
    server.failWrite = true;
    expect(await device().open()).toEqual(POSTS);
    expect(server.doc).toBe(undefined);
  });

  it('壊れたまとめは使わず、作り直す', async () => {
    const { server, device } = fakeServer(POSTS);
    for (const bad of [
      null,
      {},
      { version: 1, exercises: ['squat'], members: { a: '{' } },
      { version: 1, exercises: ['squat'], members: { a: '[[0,1,5,10]]' } },
      { version: 1, exercises: ['squat'], members: { a: '[[1,1,0,10]]' } },
      { version: 1, exercises: ['squat'], members: { a: '[[0,1,0,10]]', b: '[[0,1,0,10]]' } },
    ]) {
      server.doc = bad;
      expect(unpackRaidPosts(bad)).toBe(null);
      expect(await device().open()).toEqual(POSTS);
      expect(unpackRaidPosts(server.doc)).toEqual(POSTS);
    }
  });
});
