import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ModeProvider, useMode } from '../context/ModeContext';
import { DataProvider, useData } from '../context/DataContext';
import { DropsetProvider } from '../context/DropsetContext';
import {
  SpecialEventProvider,
  useSpecialEvent,
} from '../context/SpecialEventContext';
import Header from './Header';
import BottomNav, { type NavKey } from './BottomNav';
import { ExerciseNavProvider } from './ExerciseNav';
import ProfileModal from '../features/profile/ProfileModal';
import HomeView from '../views/HomeView';
import DailyMissionView from '../views/DailyMissionView';
import TimerView from '../views/TimerView';
import PostView from '../views/PostView';
import RankingView from '../views/RankingView';
import MyPageView from '../views/MyPageView';
import WeeklyReportView from '../views/WeeklyReportView';
import YearSummaryView from '../views/YearSummaryView';
import ChallengeView from '../views/ChallengeView';
import ExercisesView from '../views/ExercisesView';
import RaidScoreView from '../views/RaidScoreView';
import ExchangePanel from '../features/raid/ExchangePanel';
import RaidStatusPanel from '../features/raid/RaidStatusPanel';
import LoginBonus from '../features/raid/LoginBonus';
import NextFormIntro from '../features/raid/NextFormIntro';
import { useBossIntro } from '../features/raid/boss-intro';
import UpdateNotice from './UpdateNotice';
import DropsetHomeView from '../views/DropsetHomeView';
import DropsetExercisesView from '../views/DropsetExercisesView';
import DropsetRanking from '../features/dropset/DropsetRanking';
import SpecialEventApprovalModal from '../features/special/SpecialEventApprovalModal';
import SpecialEventResultModal from '../features/special/SpecialEventResultModal';
import styles from './AppShell.module.css';

/** レイドの間だけ、レイドモードにだけ出るタブ */
const isRaidOnlyTab = (k: NavKey) => k === 'exchange' || k === 'status';

export function ShellInner() {
  const { mode, setMode } = useMode();
  const { dailyMission, dailyLoading, loading: dataLoading } = useData();
  const {
    pending,
    results,
    reload: reloadSpecialEvents,
  } = useSpecialEvent();
  const [nav, setNavState] = useState<NavKey>('home');
  // サブページ（ウィークリー）から「戻る」で元のタブへ帰るため
  const prevNav = useRef<NavKey>('home');
  const setNav = (k: NavKey) => {
    if (k === nav) return;
    if (k === 'report' || k === 'exercise' || k === 'year') prevNav.current = nav;
    setNavState(k);
    window.scrollTo(0, 0);
  };
  const [profileOpen, setProfileOpen] = useState(false);
  const raidState = dailyMission?.freeRaid || null;
  const intro = useBossIntro(raidState);
  /** 答えが要るお知らせを出しているか、まだ読み込み中か */
  const asking = dataLoading || pending.length > 0 || results.length > 0;
  // 「種目詳細」で開く種目。種目一覧が該当カードまでスクロールしたら null に戻す
  const [focusExercise, setFocusExercise] = useState<string | null>(null);
  const openExercise = (key: string) => {
    setFocusExercise(key);
    // 種目一覧（ExercisesView）が「種目」タブにあるのはフリーだけ。他のモードはサブページで開く
    setNav(mode === 'free' ? 'center' : 'exercise');
  };
  const autoNavDone = useRef(false);

  // 起動時、今日のデイリーミッションが未クリアならまずその画面を開く。
  // 一度きり（ユーザーが自分でタブを移った後に引き戻さない）。
  useEffect(() => {
    if (autoNavDone.current || dailyLoading) return;
    autoNavDone.current = true;
    if (dailyMission && !dailyMission.cleared) setNavState('daily');
  }, [dailyLoading, dailyMission]);

  // 年末年始レイドの間（開始前の案内を含む）、デイリーはレイドに替わり、
  // その画面はレイドモードだけに置く。
  //   どのモードからでも「デイリー」を開いたら、レイドモードへ移る
  //   レイドモードに入ったら戦闘画面へ。出たら、レイドだけのタブからホームへ戻す
  const raidOn = !!dailyMission?.freeRaid;
  const lastMode = useRef(mode);
  useLayoutEffect(() => {
    const move = (k: NavKey) => {
      setNavState(k);
      window.scrollTo(0, 0);
    };
    const before = lastMode.current;
    lastMode.current = mode;
    if (!raidOn) {
      if (isRaidOnlyTab(nav)) move('home');
    } else if (mode === 'raid') {
      if (before !== 'raid') move('daily');
    } else if (before === 'raid') {
      if (nav === 'daily' || nav === 'center' || isRaidOnlyTab(nav)) move('home');
    } else if (nav === 'daily') {
      setMode('raid');
    }
  }, [mode, nav, raidOn, setMode]);

  return (
    <div className={`app-shell ${styles.shell} mode-${mode}`}>
      <Header onOpenProfile={() => setProfileOpen(true)} />

      <ExerciseNavProvider value={openExercise}>
        <main className={styles.main}>
          {nav === 'home' &&
            (mode === 'dropset' ? (
              <DropsetHomeView onNavigate={setNav} />
            ) : (
              <HomeView onNavigate={setNav} />
            ))}
          {nav === 'daily' && <DailyMissionView />}
          {nav === 'timer' && <TimerView />}
          {nav === 'post' && <PostView onNavigate={setNav} />}
          {nav === 'ranking' &&
            (mode === 'dropset' ? <DropsetRanking /> : <RankingView />)}
          {nav === 'center' &&
            (mode === 'weekly' ? (
              <ChallengeView />
            ) : mode === 'raid' ? (
              <RaidScoreView />
            ) : mode === 'dropset' ? (
              <DropsetExercisesView />
            ) : (
              <ExercisesView
                focusKey={focusExercise}
                onFocusDone={() => setFocusExercise(null)}
              />
            ))}
          {nav === 'exchange' && <ExchangePanel />}
          {nav === 'status' && <RaidStatusPanel />}
          {nav === 'exercise' && (
            <ExercisesView
              focusKey={focusExercise}
              onFocusDone={() => setFocusExercise(null)}
              onBack={() => setNav(prevNav.current)}
            />
          )}
          {nav === 'mypage' && (
            <MyPageView
              onOpenProfile={() => setProfileOpen(true)}
              onNavigate={setNav}
            />
          )}
          {nav === 'report' && (
            <WeeklyReportView onBack={() => setNav(prevNav.current)} />
          )}
          {nav === 'year' && (
            <YearSummaryView onBack={() => setNav(prevNav.current)} />
          )}
        </main>
      </ExerciseNavProvider>

      <BottomNav
        active={nav}
        onChange={setNav}
        mode={mode}
        raidOn={raidOn}
        dailyPending={!!dailyMission && !dailyMission.cleared}
      />

      {profileOpen && <ProfileModal onClose={() => setProfileOpen(false)} />}

      {/*
        承認者に選ばれた提案は、承認/否認を選ぶまでアプリを開くたびに出す。
        閉じる手段を用意しないことで回答漏れを防ぐ（dismissible=false）。
      */}
      {!dataLoading && pending.length > 0 && (
        <SpecialEventApprovalModal
          key={pending.map((p) => p.id).join(',')}
          proposals={pending}
          mandatory
          onClose={reloadSpecialEvents}
          onResolved={reloadSpecialEvents}
        />
      )}

      {/*
        自分の提案に3人ぶんの回答が揃ったら、結果（否認なら理由つき）を返す。
        承認依頼のほうが先。両方ある場合は回答し終えてからこちらが出る。
      */}
      {!dataLoading && pending.length === 0 && results.length > 0 && (
        <SpecialEventResultModal
          key={results.map((p) => p.id).join(',')}
          proposals={results}
          onClose={reloadSpecialEvents}
          onSeen={reloadSpecialEvents}
        />
      )}

      {/* 答えが要るお知らせが先。無ければ、その日最初に開いたときのボーナスを見せる */}
      <LoginBonus hold={asking || intro.pending} />
      {/* 鏡餅が割れて次の形態が出てくる演出。倒された後に開いた人に、この端末で1回だけ流す */}
      {raidState && intro.round && !asking && nav !== 'timer' && nav !== 'post' && (
        <NextFormIntro
          key={intro.round}
          state={raidState}
          round={intro.round}
          onSeen={intro.markSeen}
          onClose={() => {
            intro.finish();
            setNav('daily');
          }}
        />
      )}
      <UpdateNotice />
    </div>
  );
}

export default function AppShell() {
  return (
    <ModeProvider>
      <DataProvider>
        <DropsetProvider>
          <SpecialEventProvider>
            <ShellInner />
          </SpecialEventProvider>
        </DropsetProvider>
      </DataProvider>
    </ModeProvider>
  );
}
