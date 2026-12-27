// 開いたままの古い画面を見つける。
// 本番に新しい版が出ると、古い版が使っていた絵やスクリプトは配信されなくなる。
// 開いたままの画面が後から絵を読もうとすると、絵が出ない（姿が変わったボスなど）。

/** この時間より長く離れていたら、戻ったときに聞かずに読み込み直す（ミリ秒） */
export const AUTO_RELOAD_AWAY_MS = 30 * 60 * 1000;

const ENTRY = /\/assets\/[\w.-]+\.js/;

/**
 * 配信中のページ（HTML）が、いま動いているスクリプトと違う版か。
 * スクリプト名は中身が変わると変わる。HTML にスクリプトが見当たらない（通信エラーの画面など）
 * ときは、判断できないので「同じ」とする。
 */
export function isNewVersion(html: string, running: string | null): boolean {
  if (!running || !ENTRY.test(running) || !ENTRY.test(html)) return false;
  return !html.includes(running);
}

/** 今の画面を動かしているスクリプトのパス。開発中は無いので null */
export function runningEntry(): string | null {
  const src = document
    .querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')
    ?.getAttribute('src');
  return src || null;
}

/** 新しい版が出ているか。確かめられないときは false */
export async function checkNewVersion(): Promise<boolean> {
  const running = runningEntry();
  if (!running) return false;
  try {
    const res = await fetch(window.location.pathname, { cache: 'no-store' });
    return res.ok && isNewVersion(await res.text(), running);
  } catch {
    return false;
  }
}
