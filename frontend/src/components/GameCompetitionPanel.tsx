import { useState, type ReactNode } from 'react';
import { Loader2, ShieldCheck, ShieldOff, UserRound } from 'lucide-react';
import { useAuthSession } from '../api/ApiProvider';
import { useMyAlliance } from '../api/alliances';
import { selectByMode } from '../api/mode';
import { useMyInfo } from '../api/users';
import { useMockAlliance } from '../hooks/useMockAlliance';
import { GameMenuIcon } from './GameMenuIcon';
import type { SchoolId } from '../data/schoolIds';
import type { AllianceNavigation } from './ApiAllianceScreenPhone';
import { GameAllianceFlow, type AllianceScreen } from './GameAllianceFlow';
import { GamePanelTabs } from './GamePanelTabs';
import { INITIAL_MAP_CONTEXT, MapScreenPhone, type MapContext } from './MapScreenPhone';
import { MockLoadGate } from './MockLoadGate';
import type { RankingSchoolScope } from '../hooks/useRankingBoard';
import { RankingsView } from './RankingsView';

const tabs = [
  { id: 'map', label: '지도', icon: 'map' },
  { id: 'rankings', label: '순위', icon: 'rankings' },
  { id: 'alliance', label: '연합 대결', icon: 'alliance' },
] as const;
export type CompetitionTab = (typeof tabs)[number]['id'];

interface Props {
  tab: CompetitionTab;
  onTabChange: (tab: CompetitionTab) => void;
  mapContext: MapContext;
  onMapContextChange: (context: MapContext) => void;
  onVisit: (schoolId: SchoolId) => void;
  visitBlocked?: string;
  schoolScore: number;
  /** The visited school, whose 학과·개인 rankings the 순위 tab shows. */
  rankingSchool?: RankingSchoolScope | null;
  onGoToLogin: () => void;
  allianceNavigation?: AllianceNavigation;
}

function Header({ state, children, muted = false }: { state: string; children: ReactNode; muted?: boolean }) {
  return <h2 data-testid="competition-panel-header" data-header-state={state} className={muted ? 'game-competition-header-muted' : undefined}>{children}</h2>;
}

function AllianceHeader({ name, onOpenAlliance }: { name: string; onOpenAlliance: () => void }) {
  return <Header state="alliance"><button type="button" onClick={onOpenAlliance} title={name} className="game-competition-alliance-link"><GameMenuIcon name="alliance" className="size-4.5 shrink-0" /><span className="truncate">{name}</span></button></Header>;
}

function LoadingHeader() {
  return <Header state="loading"><Loader2 className="size-4 shrink-0 animate-spin text-[#8b5327]" aria-hidden="true" /><span className="text-[#8b5327]">연합 확인 중…</span></Header>;
}

function EmptyHeader() {
  return <Header state="none" muted><ShieldOff className="size-4 shrink-0" aria-hidden="true" />연합 무소속</Header>;
}

function MemberAllianceHeader({ userId, onOpenAlliance }: { userId: number; onOpenAlliance: () => void }) {
  const membership = useMyAlliance(userId, { visible: false });
  if (membership.isPending) return <LoadingHeader />;
  if (membership.isSuccess && membership.data) return <AllianceHeader name={membership.data.name} onOpenAlliance={onOpenAlliance} />;
  return <EmptyHeader />;
}

export function ApiCompetitionHeader({ onOpenAlliance }: { onOpenAlliance: () => void }) {
  const session = useAuthSession();
  const me = useMyInfo();
  if (session.status !== 'signed-in') return <Header state="guest" muted><UserRound className="size-4 shrink-0" aria-hidden="true" />게스트 모드</Header>;
  if (me.isPending) return <LoadingHeader />;
  if (me.data?.role === 'ADMIN') return <Header state="admin"><ShieldCheck className="size-4 shrink-0" aria-hidden="true" />관리자 계정</Header>;
  if (me.isError || !me.data) return <EmptyHeader />;
  return <MemberAllianceHeader userId={me.data.id} onOpenAlliance={onOpenAlliance} />;
}

export function MockCompetitionHeader({ onOpenAlliance }: { onOpenAlliance: () => void }) {
  const { currentAlliance } = useMockAlliance();
  return currentAlliance ? <AllianceHeader name={currentAlliance.name} onOpenAlliance={onOpenAlliance} /> : <EmptyHeader />;
}

const CompetitionAllianceHeader = selectByMode({ api: ApiCompetitionHeader, mock: MockCompetitionHeader });

export function GameCompetitionPanel({ tab, onTabChange, mapContext, onMapContextChange, onVisit, visitBlocked, schoolScore, rankingSchool, onGoToLogin, allianceNavigation }: Props) {
  const [allianceScreen, setAllianceScreen] = useState<AllianceScreen>('current_alliance');

  return <>
    <CompetitionAllianceHeader onOpenAlliance={() => onTabChange('alliance')} />
    <GamePanelTabs label="전국 경쟁 메뉴" tabs={tabs} selected={tab} onSelect={onTabChange}>
      {(active, openAndFocus) => {
        switch (active) {
          case 'map': return <MockLoadGate name="학교 지도" variant="panel">
            <MapScreenPhone context={mapContext} onContextChange={onMapContextChange} panel={{ onVisit, visitBlocked }} onGoToLogin={onGoToLogin} />
          </MockLoadGate>;
          case 'rankings': return <MockLoadGate name="순위" variant="panel">
            <RankingsView currentSchoolScore={schoolScore} school={rankingSchool} desktopPanel onVisitSchool={onVisit}
              visitBlocked={visitBlocked} onGoToLogin={onGoToLogin} />
          </MockLoadGate>;
          case 'alliance': return <GameAllianceFlow embedded screen={allianceScreen} onScreenChange={setAllianceScreen}
            onBack={() => openAndFocus('map')} onGoToLogin={onGoToLogin} navigation={allianceNavigation}
            onShowSchoolOnMap={(schoolId) => { onMapContextChange({ ...INITIAL_MAP_CONTEXT, focusSchoolId: schoolId }); openAndFocus('map'); }} />;
        }
      }}
    </GamePanelTabs>
  </>;
}
