import { describe, it, expect } from 'vitest';
import { initialMode } from '../last-mode';

describe('アプリを開いたときのモード', () => {
  it('前回最後に使っていたモードで開く', () => {
    ['free', 'weekly', 'dropset'].forEach((m) => {
      expect(initialMode(m, 'dropset', true)).toBe(m);
      expect(initialMode(m, 'dropset', false)).toBe(m);
    });
  });
  it('レイドを使っていたら、期間中はレイド、終わったあとはフリー', () => {
    expect(initialMode('raid', 'dropset', true)).toBe('raid');
    expect(initialMode('raid', 'dropset', false)).toBe('free');
  });
  it('新しい控えがまだ無いとき、期間中はレイドで開き、古い控えのドロップでは開かない', () => {
    expect(initialMode(null, 'dropset', true)).toBe('raid');
    expect(initialMode(null, null, true)).toBe('raid');
    expect(initialMode(null, 'dropset', false)).toBe('dropset');
    expect(initialMode(null, null, false)).toBe('free');
  });
  it('知らない値は使わない', () => {
    expect(initialMode('unknown', 'unknown', false)).toBe('free');
  });
});
