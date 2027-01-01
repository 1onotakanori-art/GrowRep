// 振り返りの見本に使う、作り物の記録（お試しのブランチだけに置く）。
// 名前も回数も架空。点、体力、討伐は、本番と同じ計算（buildFreeRaidState）で出す。
import {
  FREE_RAID_SLOTS,
  buildFreeRaidState,
  defaultFreeRaidConfig,
  freeRaidDateKeys,
  resolveFreeRaidExercises,
  type FreeRaidPost,
  type FreeRaidSlotId,
  type FreeRaidState,
} from './lib/free-raid';
import { getDailyBoundariesJST } from './lib/daily-mission';
import type { FreeExerciseMap, UserData } from './lib/types';

interface Person {
  name: string;
  /** 1日のやる気（日ごと）と、よくやる時間帯、得意な種目の重み */
  days: number[];
  hours: number[];
  likes: Record<FreeRaidSlotId, number>;
}
const like = (pushup: number, dips: number, pullup: number, kneeroll: number, squat: number) => ({
  pushup, dips, pullup, kneeroll, squat,
});
const PEOPLE: Record<string, Person> = {
  ringo: { name: 'りんご', days: [9, 7, 8, 5, 6, 8, 3, 9, 8, 9], hours: [7, 12, 21], likes: like(4, 1, 2, 3, 5) },
  mikan: { name: 'みかん', days: [3, 4, 5, 7, 9, 9, 8, 9, 11, 8], hours: [10, 19, 22], likes: like(2, 4, 5, 1, 2) },
  budou: { name: 'ぶどう', days: [7, 7, 6, 7, 7, 6, 5, 7, 7, 6], hours: [6, 18], likes: like(3, 0, 0, 5, 6) },
  momo: { name: 'もも', days: [4, 0, 5, 3, 6, 4, 9, 4, 5, 6], hours: [13, 23], likes: like(3, 1, 0, 3, 4) },
  suika: { name: 'すいか', days: [6, 8, 3, 4, 3, 7, 2, 3, 6, 7], hours: [9, 16, 20], likes: like(3, 3, 4, 2, 1) },
  lemon: { name: 'レモン', days: [2, 3, 2, 0, 3, 2, 3, 4, 2, 5], hours: [8, 21], likes: like(1, 0, 1, 2, 4) },
};
/** 1回の投稿の、種目ごとの回数のめやす */
const SIZE: Record<FreeRaidSlotId, number> = { pushup: 25, dips: 18, pullup: 10, kneeroll: 22, squat: 50 };

/** いつも同じ並びになる乱数 */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function sampleRecapState(nowText = '2027-01-05T00:00:00+09:00'): FreeRaidState {
  const now = new Date(nowText);
  const random = seeded(20261226);
  const posts: FreeRaidPost[] = [];
  freeRaidDateKeys().forEach((key, day) => {
    const start = getDailyBoundariesJST(key).start.getTime();
    Object.entries(PEOPLE).forEach(([userId, p]) => {
      for (let i = 0; i < p.days[day]; i++) {
        const hour = p.hours[i % p.hours.length] + random() * 1.8 - 0.4;
        const all = FREE_RAID_SLOTS.reduce((sum, s) => sum + p.likes[s.id], 0);
        let r = random() * all;
        const slot = FREE_RAID_SLOTS.find((s) => (r -= p.likes[s.id]) < 0) ?? FREE_RAID_SLOTS[0];
        const value = Math.round(SIZE[slot.id] * (0.75 + random() * 1.35));
        const date = new Date(start + Math.min(23.95, Math.max(0, hour)) * 3600000);
        posts.push({ userId, exerciseType: slot.id, value, date });
      }
    });
  });
  const config = defaultFreeRaidConfig();
  const exercises = Object.fromEntries(
    FREE_RAID_SLOTS.map((s) => [
      s.id,
      { name: s.exerciseNames[0], rule: '', icon: '', tags: [], barbarian: false },
    ]),
  ) as unknown as FreeExerciseMap;
  return buildFreeRaidState({
    dateKey: freeRaidDateKeys()[9],
    userId: 'ringo',
    config,
    exercises: resolveFreeRaidExercises(exercises, config),
    posts: posts.filter((p) => p.date < now),
    usersMap: Object.fromEntries(
      Object.entries(PEOPLE).map(([id, p]) => [id, { userName: p.name }]),
    ) as unknown as Record<string, UserData>,
    now,
  });
}
