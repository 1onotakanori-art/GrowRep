import { describe, it, expect } from 'vitest';
import { readCheaply, type CheapSnap } from '../cheap-read';

interface Row {
  id: string;
  t: number;
}
const MIN = 60 * 1000;

/** サーバーと端末の控えのまね。読んだ件数を数える */
function world(closed = false) {
  const server = new Map<string, Row>();
  const cache = new Map<string, Row>();
  const s = { read: 0, fulls: 0, mark: null as number | null, online: true, quota: true };
  const snap = (rows: Row[], fromCache = false): CheapSnap<Row> => ({
    rows,
    saved: rows.length,
    newest: rows.reduce((m, r) => Math.max(m, r.t), 0),
    fromCache,
  });
  const read = () =>
    readCheaply<Row>({
      getMark: () => s.mark,
      setMark: (m) => {
        s.mark = m;
      },
      full: async () => {
        if (!s.online) return snap([...cache.values()], true);
        s.fulls += 1;
        s.read += server.size;
        cache.clear();
        server.forEach((r) => cache.set(r.id, r));
        return snap([...cache.values()]);
      },
      cached: async () => snap([...cache.values()]),
      count: async () => {
        if (!s.online) throw new Error('offline');
        s.read += 1;
        return server.size;
      },
      pullSince: closed
        ? undefined
        : async (since) => {
            const fresh = [...server.values()].filter((r) => r.t >= since);
            s.read += Math.max(1, fresh.length);
            fresh.forEach((r) => cache.set(r.id, r));
          },
    });
  const add = (id: string, t: number) => server.set(id, { id, t });
  for (let i = 0; i < 1000; i += 1) add(`old${i}`, i * MIN);
  const same = async () =>
    expect((await read()).map((r) => r.id).sort()).toEqual([...server.keys()].sort());
  return { server, cache, s, add, read, same };
}

describe('投稿を、読み取り件数を抑えて読む', () => {
  it('2回目からは、増えたぶんと件数だけを読む', async () => {
    const w = world();
    await w.same();
    expect(w.s.read).toBe(1000);
    w.s.read = 0;
    w.add('new', 2000 * MIN);
    await w.same();
    await w.same();
    expect(w.s.read).toBeLessThan(20);
    expect(w.s.fulls).toBe(1);
  });

  it('ほかの端末で消された投稿は残らない', async () => {
    const w = world();
    await w.same();
    w.server.delete('old5');
    await w.same();
    expect(w.s.fulls).toBe(2);
  });

  it('1件消えて1件増えても取り違えない', async () => {
    const w = world();
    await w.same();
    w.server.delete('old5');
    w.add('new', 2000 * MIN);
    await w.same();
  });

  it('控えが一部だけの端末（フィードだけ見た端末など）では、全部読む', async () => {
    const w = world();
    w.cache.set('old999', { id: 'old999', t: 999 * MIN });
    await w.same();
    expect(w.s.fulls).toBe(1);
  });

  it('控えが消えていたら、全部読み直す', async () => {
    const w = world();
    await w.same();
    w.cache.clear();
    await w.same();
    expect(w.s.fulls).toBe(2);
  });

  it('つながらないときは控えを返し、目印は付けない', async () => {
    const w = world();
    w.s.online = false;
    expect(await w.read()).toEqual([]);
    expect(w.s.mark).toBeNull();
    w.s.online = true;
    await w.same();
    w.s.online = false;
    expect(await w.read()).toHaveLength(1000);
  });

  it('もう増えない範囲は、件数だけで確かめる', async () => {
    const w = world(true);
    await w.same();
    w.s.read = 0;
    await w.same();
    expect(w.s.read).toBe(1);
    w.server.delete('old1');
    await w.same();
  });
});
