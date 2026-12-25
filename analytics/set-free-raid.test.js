import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFreeRaidDoc } from './set-free-raid.js';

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

test('名前を uid に、枠を種目キーに引き当てる', () => {
  const { doc, errors } = buildFreeRaidDoc({ goal: 10000, members: { テスト1: row } }, users, exercises);
  assert.deepEqual(errors, []);
  assert.deepEqual(doc, {
    goal: 10000,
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
