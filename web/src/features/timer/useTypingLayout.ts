import { useEffect, useState, type CSSProperties, type RefObject } from 'react';

/** キーボードが開ききるまでの待ち時間（ミリ秒）。resize が来ない端末でも一度は合わせる */
const SETTLE_MS = 350;
const GAP = 8;

/**
 * 入力中もタイマーが見えるように、画面の位置を合わせる。
 *
 * iOS はキーボードを開いても画面の高さ（dvh）を変えず、見えている範囲だけを
 * 狭めて上へずらす。そこで visualViewport から次の2つを測って CSS 変数で渡す。
 * - --keyboard: キーボードの高さ。画面の下に足して、下端の入力欄まで上げられるようにする
 * - --visual-top: 見えている範囲の上端。貼り付けたタイマーをその中に収める
 */
export function useTypingLayout(
  typing: boolean,
  stage: RefObject<HTMLElement>,
): CSSProperties | undefined {
  const [view, setView] = useState({ keyboard: 0, top: 0 });

  useEffect(() => {
    if (!typing) return;
    const vv = window.visualViewport;
    let raf = 0;

    const measure = () => {
      const keyboard = vv ? Math.max(0, Math.round(
            Math.max(window.innerHeight, document.documentElement.clientHeight) -
              vv.height,
          )) : 0;
      const top = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      setView((cur) =>
        cur.keyboard === keyboard && cur.top === top ? cur : { keyboard, top },
      );
    };

    // タイマーの下に入力欄が続く位置までスクロールする
    const align = () => {
      measure();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const input = document.activeElement;
        const timer = stage.current;
        if (!timer || !(input instanceof HTMLElement)) return;
        const visibleTop = vv?.offsetTop ?? 0;
        const visibleBottom = visibleTop + (vv?.height ?? window.innerHeight);
        const box = input.getBoundingClientRect();
        const timerBottom = timer.getBoundingClientRect().bottom;
        if (box.bottom > visibleBottom - GAP) {
          window.scrollBy(0, box.bottom - visibleBottom + GAP);
        } else if (box.top < timerBottom + GAP) {
          window.scrollBy(0, box.top - timerBottom - GAP);
        }
      });
    };

    const settle = window.setTimeout(align, SETTLE_MS);
    vv?.addEventListener('resize', align);
    vv?.addEventListener('scroll', measure);
    document.addEventListener('focusin', align);
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', align);
      vv?.removeEventListener('scroll', measure);
      document.removeEventListener('focusin', align);
      setView({ keyboard: 0, top: 0 });
    };
  }, [typing, stage]);

  if (!typing) return undefined;
  return {
    '--keyboard': `${view.keyboard}px`,
    '--visual-top': `${view.top}px`,
  } as CSSProperties;
}
