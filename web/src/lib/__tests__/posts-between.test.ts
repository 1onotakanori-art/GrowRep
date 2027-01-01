import { describe, expect, it, vi } from 'vitest';

vi.mock('../firebase', () => ({ db: {}, auth: {} }));
import { postsBetween } from '../posts';
import type { Post } from '../types';

const post = (id: string, t: number | null | undefined) =>
  ({
    id,
    timestamp: t === undefined ? undefined : t === null ? null : { toMillis: () => t },
  }) as unknown as Post;
const ids = (ps: Post[]) => ps.map((p) => p.id).join();

describe('期間の投稿', () => {
  const posts = [post('a', 9), post('b', 10), post('c', 19), post('d', 20), post('e', null), post('f', undefined)];
  it('始まりは含み、終わりは含まない', () => {
    expect(ids(postsBetween(posts, 10, 20, 100))).toBe('b,c');
  });
  it('送信中の投稿は、いまが期間の中なら数える', () => {
    expect(ids(postsBetween(posts, 10, 20, 15))).toBe('b,c,e');
  });
});
