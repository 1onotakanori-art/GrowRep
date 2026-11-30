import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useSpecialEvent } from '../context/SpecialEventContext';
import { useMode } from '../context/ModeContext';
import { getProposableWeeks } from '../lib/special-event';
import { prefetchProposalFormData } from '../lib/special-event-engine';
import { ViewHeader, Segmented } from '../components/ui';
import ProgressChart from '../features/progress/ProgressChart';
import ActivityHeatmap from '../features/progress/ActivityHeatmap';
import DropsetWeightChart from '../features/dropset/DropsetWeightChart';
import SpecialEventProposalModal from '../features/special/SpecialEventProposalModal';
import SpecialEventApprovalModal from '../features/special/SpecialEventApprovalModal';
import SpecialEventInboxModal from '../features/special/SpecialEventInboxModal';
import SuggestionBoxModal from '../features/suggestion/SuggestionBoxModal';
import { useWeeklyReportUnseen } from '../hooks/useWeeklyReportUnseen';
import type { NavKey } from '../shell/BottomNav';
import type { SpecialEventProposal } from '../lib/special-event';
import styles from './MyPageView.module.css';

export default function MyPageView({
  onOpenProfile,
  onNavigate,
}: {
  onOpenProfile: () => void;
  onNavigate: (k: NavKey) => void;
}) {
  const { user, userData, isGuest } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pending, reload } = useSpecialEvent();
  const { mode } = useMode();
  const weeklyUnseen = useWeeklyReportUnseen();
  const displayName = userData?.userName || (isGuest ? 'ゲスト' : 'ユーザー');

  const [proposalOpen, setProposalOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [approving, setApproving] = useState<SpecialEventProposal[] | null>(
    null,
  );

  // 「特別イベント提案」を押した時に待たせないよう、マイページを開いた時点で
  // 承認者候補と週の提案状況を先読みしておく（失敗は無視）。
  useEffect(() => {
    if (!user || isGuest) return;
    prefetchProposalFormData(getProposableWeeks().map((w) => w.mondayKey));
  }, [user, isGuest]);

  return (
    <div className="fade-in">
      <ViewHeader icon="fa-user" title="マイページ" />

      {/* ── 設定 ── */}
      <section className={styles.section}>
        <SectionTitle icon="fa-gear" title="設定" />
        <button className={styles.profileCard} onClick={onOpenProfile}>
          <span className={styles.avatar}>{displayName.charAt(0)}</span>
          <div className={styles.pInfo}>
            <span className={styles.pName}>{displayName}</span>
            <span className={styles.pEmail}>{user?.email}</span>
          </div>
          <i className="fa-solid fa-chevron-right" />
        </button>

        <div className={styles.themeRow}>
          <span className={styles.subLabel}>
            <i className="fa-solid fa-palette" /> テーマ
          </span>
          <Segmented<'light' | 'dark' | 'system'>
            options={[
              { value: 'light', label: 'ライト' },
              { value: 'dark', label: 'ダーク' },
              { value: 'system', label: '自動' },
            ]}
            value={theme}
            onChange={setTheme}
          />
        </div>
      </section>

      {/* ── 申請・お知らせ ── */}
      <section className={styles.section}>
        <SectionTitle icon="fa-paper-plane" title="申請・お知らせ" />
        <div className={styles.eventRow}>
          <button
            className={styles.eventBtn}
            onClick={() => onNavigate('report')}
          >
            <i className="fa-solid fa-newspaper" />
            ウィークリー
            {weeklyUnseen && <span className={styles.newBadge}>NEW</span>}
          </button>
          <button
            className={styles.eventBtn}
            onClick={() => setProposalOpen(true)}
          >
            <i className="fa-solid fa-wand-magic-sparkles" />
            特別イベント提案
          </button>
          <button
            className={styles.eventBtn}
            onClick={() => setInboxOpen(true)}
          >
            <i className="fa-solid fa-user-check" />
            イベント承認
            {pending.length > 0 && (
              <span className={styles.eventBadge}>{pending.length}</span>
            )}
          </button>
          <button
            className={styles.eventBtn}
            onClick={() => setSuggestionOpen(true)}
          >
            <i className="fa-solid fa-envelope-open-text" />
            意見箱
          </button>
        </div>
      </section>

      {/* ── 成長ログ ── */}
      <section className={styles.section}>
        <SectionTitle icon="fa-seedling" title="成長ログ" />
        <span className={styles.subLabel}>
          <i className="fa-solid fa-calendar-days" /> 投稿の記録
        </span>
        <div className={styles.block}>
          <ActivityHeatmap />
        </div>

        {/* ドロップセットは記録の形が違う（重量 + 3セット）ので専用グラフに差し替える。 */}
        <span className={styles.subLabel}>
          <i className="fa-solid fa-chart-line" /> 成長記録
        </span>
        {mode === 'dropset' ? <DropsetWeightChart /> : <ProgressChart />}
      </section>

      {proposalOpen && (
        <SpecialEventProposalModal
          onClose={() => setProposalOpen(false)}
          onSubmitted={reload}
        />
      )}
      {inboxOpen && (
        <SpecialEventInboxModal
          onClose={() => setInboxOpen(false)}
          onOpenApproval={(list) => {
            setInboxOpen(false);
            setApproving(list);
          }}
        />
      )}
      {suggestionOpen && (
        <SuggestionBoxModal onClose={() => setSuggestionOpen(false)} />
      )}
      {approving && (
        <SpecialEventApprovalModal
          proposals={approving}
          onClose={() => setApproving(null)}
          onResolved={reload}
        />
      )}
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <h3 className={styles.sectionTitle}>
      <i className={`fa-solid ${icon}`} />
      {title}
    </h3>
  );
}
