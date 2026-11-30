import { describe, expect, it } from 'vitest';
import { exerciseCreatorName } from '../exercise-creator';

describe('exerciseCreatorName', () => {
  it('ユーザー一覧にいれば最新の名前を使う', () => {
    expect(
      exerciseCreatorName(
        { createdBy: 'u1', createdByName: '旧い名前' },
        { u1: { userName: 'たかし' } },
      ),
    ).toBe('たかし');
  });

  it('ユーザー一覧にいなければ保存時の名前を使う', () => {
    expect(
      exerciseCreatorName({ createdBy: 'gone', createdByName: 'じろう' }, {}),
    ).toBe('じろう');
  });

  it('ユーザー名が空なら保存時の名前に戻る', () => {
    expect(
      exerciseCreatorName(
        { createdBy: 'u1', createdByName: 'じろう' },
        { u1: { userName: '  ' } },
      ),
    ).toBe('じろう');
  });

  it('名前が分からなければ null', () => {
    expect(exerciseCreatorName({}, {})).toBeNull();
    expect(exerciseCreatorName({ createdByName: 'Unknown' }, {})).toBeNull();
    expect(exerciseCreatorName(undefined, {})).toBeNull();
  });
});
