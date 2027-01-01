import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetLocal, localMemo } from '../local-memo';

describe('端末に残す控え', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('期限のあいだは読み直さず、過ぎたら読み直す', async () => {
    const load = vi.fn().mockResolvedValueOnce({ a: 1 }).mockResolvedValueOnce({ a: 2 });
    expect(await localMemo('k', 1000, load, 0)).toEqual({ a: 1 });
    expect(await localMemo('k', 1000, load, 999)).toEqual({ a: 1 });
    expect(await localMemo('k', 1000, load, 1000)).toEqual({ a: 2 });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('自分で変えたあとは、すぐ読み直す', async () => {
    const load = vi.fn().mockResolvedValue(1);
    await localMemo('k', 1000, load, 0);
    forgetLocal('k');
    await localMemo('k', 1000, load, 1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('読めなかったときは、失敗を残さない', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(3);
    await expect(localMemo('k', 1000, load, 0)).rejects.toThrow('x');
    expect(await localMemo('k', 1000, load, 1)).toBe(3);
  });

  it('壊れた控えや、時計が戻った端末では読み直す', async () => {
    store.set('k', '{');
    expect(await localMemo('k', 1000, async () => 1, 5000)).toBe(1);
    expect(await localMemo('k', 1000, async () => 2, 10)).toBe(2);
  });
});
