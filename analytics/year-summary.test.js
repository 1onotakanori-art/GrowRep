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
  assert.equal(a.radar.find((r) => r.label === '胸肩').score, 75);
  assert.equal(a.radar.find((r) => r.label === '脚').score, null);
  assert.equal(a.activity.posts, 2);
});
