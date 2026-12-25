import { describe, it, expect } from 'vitest';
import {
  MULTI_SET_MAX,
  MULTI_SET_VALUE_MAX,
  collectSetValues,
  stepSetValue,
} from '../multi-set';

describe('stepSetValue', () => {
  it('押したぶんだけ増減する', () => {
    expect([1, 5, 10, 10, -1].reduce(stepSetValue, 0)).toBe(25);
  });

  it('0より下にはならない', () => {
    expect(stepSetValue(0, -1)).toBe(0);
  });

  it('1セットの上限を超えない', () => {
    expect(stepSetValue(MULTI_SET_VALUE_MAX - 3, 10)).toBe(MULTI_SET_VALUE_MAX);
  });
});

describe('collectSetValues', () => {
  it('空欄と0を捨てて順番を保つ', () => {
    expect(collectSetValues(['15', '', '0', ' 12 ', '10'])).toEqual({
      values: [15, 12, 10],
      error: null,
    });
  });

  it('全部空なら empty', () => {
    expect(collectSetValues(['', '0']).error).toBe('empty');
  });

  it('小数・負・上限超えは invalid', () => {
    expect(collectSetValues(['10', '2.5']).error).toBe('invalid');
    expect(collectSetValues(['-3']).error).toBe('invalid');
    expect(collectSetValues([String(MULTI_SET_VALUE_MAX + 1)]).error).toBe(
      'invalid',
    );
    expect(collectSetValues([String(MULTI_SET_VALUE_MAX)]).error).toBeNull();
  });

  it('セット数の上限を超えたら too-many', () => {
    const raw = Array.from({ length: MULTI_SET_MAX + 1 }, () => '5');
    expect(collectSetValues(raw).error).toBe('too-many');
  });
});
