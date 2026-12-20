import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longestStreak, percentileRank, unitOf, buildYearSummary } from './year-summary.js';

test('longestStreak は連続した日付の最長', () => {
  assert.equal(longestStreak(['2026-03-01', '2026-03-02', '2026-03-04', '2026-03-05', '2026-03-06']), 3);
  assert.equal(longestStreak([]), 0);
});

test('percentileRank は相手がいなければ null、真ん中は 50', () => {
  assert.equal(percentileRank([10], 10), null);
  assert.equal(percentileRank([10, 20, 30], 20), 50);
});

test('unitOf は種目名から単位を推測', () => {
  assert.equal(unitOf('Lシット(秒)'), '秒');
  assert.equal(unitOf('懸垂(セット)'), 'セット');
  assert.equal(unitOf('プッシュアップ'), '回');
});

test('buildYearSummary は部位レーダーを5軸で返し、全身は数えない', () => {
  const ts = (d) => `${d}T12:00:00.000Z`;
  const ds = {
    meta: { exportedAt: '2026-12-20T12:00:00.000Z' },
    users: [{ uid: 'a', userName: 'A' }, { uid: 'b', userName: 'B' }],
    exercises: [
      { key: 'push', name: 'プッシュアップ', tags: ['胸', '腕'] },
      { key: 'burpee', name: 'バーピー', tags: ['全身'] },
    ],
    posts: [
      { id: '1', uid: 'a', exerciseKey: 'push', value: 30, timestamp: ts('2026-05-01'), likes: [], comments: [] },
      { id: '2', uid: 'b', exerciseKey: 'push', value: 10, timestamp: ts('2026-05-02'), likes: [], comments: [] },
      { id: '3', uid: 'a', exerciseKey: 'burpee', value: 5, timestamp: ts('2026-05-03'), likes: [], comments: [] },
      { id: '4', uid: 'b', exerciseKey: 'burpee', value: 50, timestamp: ts('2026-05-03'), likes: [], comments: [] },
    ],
    weeklyChampions: [],
    weeklyHistory: [],
    dailyMission: { history: {} },
  };
  const s = buildYearSummary(ds, { year: 2026 });
  const a = s.members.find((m) => m.userName === 'A');
  assert.deepEqual(a.radar.map((r) => r.label), ['胸肩', '腕', '腹', '脚', '背中']);
  assert.equal(a.radar.find((r) => r.label === '胸肩').raw, 75);
  assert.equal(a.radar.find((r) => r.label === '脚').raw, null);
  assert.equal(a.radar.find((r) => r.label === '脚').score, null);
  // 胸肩と腕はどちらも 75 で自分の平均と同じ → 偏差値 50
  assert.equal(a.radar.find((r) => r.label === '胸肩').score, 50);
  assert.equal(a.activity.posts, 2);
});

test('レーダーの偏差値は自分の平均を50にし、物差しはメンバー共通', () => {
  const ts = (d) => `${d}T12:00:00.000Z`;
  let id = 0;
  const post = (uid, exerciseKey, value) => ({ id: String(++id), uid, exerciseKey, value, timestamp: ts('2026-05-01'), likes: [], comments: [] });
  const ds = {
    meta: { exportedAt: '2026-12-20T12:00:00.000Z' },
    users: [{ uid: 'a', userName: 'A' }, { uid: 'b', userName: 'B' }],
    exercises: [
      { key: 'push', name: 'プッシュアップ', tags: ['胸'] },
      { key: 'squat', name: 'スクワット', tags: ['脚'] },
    ],
    // A は胸が上・脚が下、B はその逆 → raw は 75 / 25 と 25 / 75
    posts: [post('a', 'push', 30), post('b', 'push', 10), post('a', 'squat', 10), post('b', 'squat', 30)],
    weeklyChampions: [],
    weeklyHistory: [],
    dailyMission: { history: {} },
  };
  const s = buildYearSummary(ds, { year: 2026 });
  const a = s.members.find((m) => m.userName === 'A');
  assert.equal(s.meta.radarSd, 25);
  assert.equal(a.radar.find((r) => r.label === '胸肩').score, 60);
  assert.equal(a.radar.find((r) => r.label === '脚').score, 40);
});

test('夏のレイド期間のレイド種目への投稿は投稿数と自己ベストに入れず、活動した日には数える', () => {
  const ds = {
    meta: { exportedAt: '2026-12-20T12:00:00.000Z' },
    users: [{ uid: 'a', userName: 'A' }],
    exercises: [{ key: 'raid', name: 'スクワット(レイド)', tags: ['脚', 'レイド'] }],
    posts: [
      { id: '1', uid: 'a', exerciseKey: 'raid', value: 10, timestamp: '2026-08-10T03:00:00.000Z', likes: [], comments: [] },
      { id: '2', uid: 'a', exerciseKey: 'raid', value: 20, timestamp: '2026-08-10T04:00:00.000Z', likes: [], comments: [] },
      { id: '3', uid: 'a', exerciseKey: 'raid', value: 15, timestamp: '2026-09-01T03:00:00.000Z', likes: [], comments: [] },
      { id: '4', uid: 'a', exerciseKey: 'raid', value: 25, timestamp: '2026-09-02T03:00:00.000Z', likes: [], comments: [] },
    ],
    weeklyChampions: [],
    weeklyHistory: [],
    dailyMission: { history: {} },
  };
  const a = buildYearSummary(ds, { year: 2026 }).members[0];
  assert.equal(a.activity.posts, 2);
  assert.equal(a.activity.activeDays, 3);
  assert.equal(a.exercises.personalBests.total, 1);
  assert.equal(a.raid.total, 30);
});
