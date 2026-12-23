import { useEffect, useState, type CSSProperties, type RefObject } from 'react';

/**
 * iOS がキーボードに合わせて画面をずらし終えるまでの目安（ミリ秒）。
 * ずれるタイミングは決まっていないので、この間は何度か位置を合わせ直す
 */
const SETTLE_MS = 1200;
const RETRY_MS = [0, 120, 300, 500, 800];
const GAP = 8;

/**
 * 記録メモの入力中、タイマーと入力欄が重ならずに両方見えるように位置を合わせる。
 *
 * iOS はキーボードを開いても画面の高さ（dvh）を変えず、見えている範囲だけを
 * 狭めて上へずらす。しかもフォーカスした瞬間の古い配置でずらすので、行き過ぎる。
 * そこで、
 * 1. タイマーと入力欄が見えている高さに収まるなら、ずれを戻す（scrollTo(0, 0)）
 * 2. それでも残ったずれは --typing-shift にして、中身ごと下げる
 * 3. 収まらない（セットが多い）ときは、タイマーだけ上端（--visual-top）に貼り付け、
 *    入力欄がその下に隠れたぶんだけ戻す
 */
export function useTypingLayout(
  typing: boolean,
  stage: RefObject<HTMLElement>,
): CSSProperties | undefined {
  const [view, setView] = useState({ top: 0, shift: 0 });

  useEffect(() => {
    if (!typing) return;
    const vv = window.visualViewport;
    let settleUntil = 0;
    let timers: number[] = [];

    const place = () => {
      const timer = stage.current;
      const screen = timer?.parentElement;
      const panel = timer?.nextElementSibling;
      if (!timer || !screen || !panel) return;

      const style = getComputedStyle(screen);
      const headerHeight = parseFloat(style.getPropertyValue('--header-h')) || 0;
      const visibleHeight = vv?.height ?? window.innerHeight;
      const needed =
        headerHeight +
        GAP * 2 +
        timer.getBoundingClientRect().height +
        parseFloat(style.rowGap || '0') +
        panel.getBoundingClientRect().height;
      const fits = needed <= visibleHeight;
      const settling = Date.now() < settleUntil;

      if (fits && settling && (window.scrollY > 0 || (vv?.offsetTop ?? 0) > 0)) {
        window.scrollTo(0, 0);
      }

      const top = Math.max(0, Math.round(vv?.offsetTop ?? 0));
      // 中身の本来の上端。screen の位置は --typing-shift の影響を受けない
      const natural =
        screen.getBoundingClientRect().top +
        (parseFloat(style.getPropertyValue('--sp-4')) || 0);
      const shift = fits
        ? Math.max(0, Math.round(Math.max(headerHeight, top) + GAP - natural))
        : 0;
      setView((cur) => (cur.top === top && cur.shift === shift ? cur : { top, shift }));

      if (!fits && settling) {
        const input = document.activeElement;
        if (input instanceof HTMLElement && panel.contains(input)) {
          const hidden =
            Math.max(headerHeight, top) +
            GAP * 2 +
            timer.getBoundingClientRect().height -
            input.getBoundingClientRect().top;
          if (hidden > 0) window.scrollBy(0, -hidden);
        }
      }
    };

    const settle = () => {
      settleUntil = Date.now() + SETTLE_MS;
      timers.forEach((id) => window.clearTimeout(id));
      timers = RETRY_MS.map((ms) => window.setTimeout(place, ms));
    };

    settle();
    vv?.addEventListener('resize', settle);
    vv?.addEventListener('scroll', place);
    document.addEventListener('focusin', settle);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      vv?.removeEventListener('resize', settle);
      vv?.removeEventListener('scroll', place);
      document.removeEventListener('focusin', settle);
      setView({ top: 0, shift: 0 });
    };
  }, [typing, stage]);

  if (!typing) return undefined;
  return {
    '--visual-top': `${view.top}px`,
    '--typing-shift': `${view.shift}px`,
  } as CSSProperties;
}
