import { EmptyState, ViewHeader } from '../../components/ui';

/** 「交換」タブ。中身はこれから。使えるようになるまでは案内だけを出す。 */
export default function ExchangePanel() {
  return (
    <div className="fade-in">
      <ViewHeader icon="fa-gift" title="交換" />
      <EmptyState
        icon="fa-lock"
        message="もうすぐ解禁。使えるようになったら、この画面に並びます"
      />
    </div>
  );
}
