import { describe, expect, it } from 'vitest';
import { isNewVersion } from '../app-version';

const page = (js: string) =>
  `<script type="module" crossorigin src="/assets/${js}"></script><div id="root"></div>`;

describe('isNewVersion', () => {
  it('配信中のページが別のスクリプトを指していれば、新しい版', () => {
    expect(isNewVersion(page('main-BBBB.js'), '/assets/main-AAAA.js')).toBe(true);
    expect(isNewVersion(page('main-AAAA.js'), '/assets/main-AAAA.js')).toBe(false);
  });
  it('判断できないときは、読み込み直さない', () => {
    // 通信エラーの画面など、スクリプトの無い HTML
    expect(isNewVersion('<h1>502</h1>', '/assets/main-AAAA.js')).toBe(false);
    expect(isNewVersion('', '/assets/main-AAAA.js')).toBe(false);
    // 開発中（まとめたスクリプトが無い）
    expect(isNewVersion(page('main-BBBB.js'), null)).toBe(false);
    expect(isNewVersion(page('main-BBBB.js'), '/src/main.tsx')).toBe(false);
  });
});
