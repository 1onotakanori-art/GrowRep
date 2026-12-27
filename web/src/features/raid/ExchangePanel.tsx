import { useEffect } from 'react';
import { useData } from '../../context/DataContext';
import { ViewHeader } from '../../components/ui';
import GachaCard from './GachaCard';
import { ItemCard, TitleCard } from './RaidItems';

/** 「交換」タブ。コインでガチャを引き、出たアイテムと称号を使う。 */
export default function ExchangePanel() {
  const { dailyMission, reloadDailyMission } = useData();
  const state = dailyMission?.freeRaid || null;
  const raidOn = !!state;

  // 開いたときに、ほかの人の差し入れも取り込む
  useEffect(() => {
    if (raidOn) reloadDailyMission();
  }, [raidOn, reloadDailyMission]);

  if (!state) return null;
  return (
    <div className="fade-in">
      <ViewHeader icon="fa-gift" title="交換" />
      <GachaCard state={state} />
      <ItemCard state={state} />
      <TitleCard state={state} />
    </div>
  );
}
