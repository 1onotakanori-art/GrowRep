// 端末に残す控え。期限のあいだは、サーバーを読まずに同じ値を使う（読み取り件数を抑える）。
// 点やコインのように、全員でそろっていないと困る値には使わない。

interface Saved<T> {
  at: number;
  value: T;
}

/** 控えが期限内ならそれを、なければ load の結果を残して返す。残せない端末では毎回 load する。 */
export async function localMemo<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  now: number = Date.now(),
): Promise<T> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null') as Saved<T> | null;
    // 端末の時計が戻っていたら使わない
    if (saved && saved.at <= now && now - saved.at < ttlMs) return saved.value;
  } catch {
    // 読めない控えは捨てて、読み直す
  }
  const value = await load();
  try {
    localStorage.setItem(key, JSON.stringify({ at: now, value } satisfies Saved<T>));
  } catch {
    // 残せなくても表示はできる
  }
  return value;
}

export function forgetLocal(...keys: string[]): void {
  try {
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // 消せなくても、期限が来れば読み直す
  }
}
