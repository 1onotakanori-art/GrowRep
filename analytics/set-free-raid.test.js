import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFreeRaidDoc, regenHistoryChanged } from './set-free-raid.js';

const exercises = {
  a: { name: 'プッシュアップ（レイド）' },
  a2: { name: 'プッシュアップ' },
  b: { name: 'ディップス(レイド)' },
  c: { name: '懸垂(レイド)' },
  d: { name: '膝コロ' },
  e: { name: 'スクワット(レイド)' },
};
const users = [
  { id: 'u1', userName: 'テスト1' },
  { id: 'u2', userName: '同名' },
  { id: 'u3', userName: '同名' },
];
const row = { pushup: 0.8, dips: 1, pullup: 1.1, kneeroll: 1.2, squat: 0.9 };

const step = { from: '2026-12-26T07:00:00+09:00', perHour: 5 };

test('名前を uid に、枠を種目キーに引き当てる', () => {
  const { doc, errors } = buildFreeRaidDoc({ goal: 10000, regen: [step], members: { テスト1: row } }, users, exercises);
  assert.deepEqual(errors, []);
  assert.deepEqual(doc, {
    goal: 10000,
    regen: [step],
    exercises: { pushup: 'a', dips: 'b', pullup: 'c', kneeroll: 'd', squat: 'e' },
    personal: { u1: row },
  });
});

test('いない人・同名・倍率の抜け・種目なしは止める', () => {
  const { d, ...noKnee } = exercises;
  const { errors } = buildFreeRaidDoc(
    { goal: 10000, members: { いない: row, 同名: row, テスト1: { ...row, squat: undefined } } },
    users,
    noKnee
  );
  assert.equal(errors.length, 4);
});

test('超回復の時刻は日本時間の書き方だけ、速さは 0〜1000 だけを受け付ける', () => {
  const regen = [step, { from: '2026-12-31', perHour: 10 }, { ...step, perHour: '10' }];
  const { errors } = buildFreeRaidDoc({ goal: 10000, regen, members: {} }, users, exercises);
  assert.equal(errors.length, 2);
});

test('過ぎた時刻の超回復は変えられず、これからの行は足せる', () => {
  const now = Date.parse('2026-12-30T12:00:00+09:00');
  const later = { from: '2026-12-31T00:00:00+09:00', perHour: 15 };
  const passed = { from: '2026-12-30T00:00:00+09:00', perHour: 15 };
  assert.equal(regenHistoryChanged([step], [step, later], now), false);
  assert.equal(regenHistoryChanged([step], [step, passed], now), true);
  assert.equal(regenHistoryChanged([step], [{ ...step, perHour: 8 }], now), true);
  assert.equal(regenHistoryChanged([step], [{ ...step, perHour: 8 }], Date.parse('2026-12-26T00:00:00+09:00')), false);
});
