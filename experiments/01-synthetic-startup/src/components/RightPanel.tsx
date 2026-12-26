import React, { useMemo, useState } from 'react';
import {
  CompanyMetrics,
  CrmDeal,
  DealSegment,
  DealStage,
  DeliverableEvent,
  DirectMessage,
  Employee,
  RepoName,
  RepoState,
  SimulationCost,
  SlackChannel,
  SlackMessage,
  WorkCounters,
} from '../types';
import {
  ACTIVE_STAGES,
  computePipelineSummary,
  REPO_NAMES,
} from '../engine/seriesAWorld';
import {
  Activity,
  AlertOctagon,
  Briefcase,
  Building2,
  CheckCircle2,
  Cpu,
  EyeOff,
  GitCommitHorizontal,
  GitPullRequest,
  Hash,
  Lock,
  MessageSquareLock,
  Rocket,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

interface RightPanelProps {
  week: number;
  metrics: CompanyMetrics;
  avgMorale: number;
  employees: Employee[];
  activeCount: number;
  totalCount: number;
  messages: SlackMessage[];
  dailyMsgCount: number;
  directMessages: DirectMessage[];
  unreadDmCount: number;
  onMarkDmsRead: () => void;
  deals: CrmDeal[];
  repo: RepoState;
  deliverables: DeliverableEvent[];
  dailyWork: WorkCounters;
  totalWork: WorkCounters;
  cost: SimulationCost;
  hasLiveKey?: boolean;
  onToggleMode?: () => void;
  onSelectEmployee: (id: string) => void;
  compactMode?: boolean;
}

type MainTab = 'slack' | 'crm' | 'repo' | 'work' | 'biz';

const CHANNELS: Array<'ALL' | SlackChannel> = [
  'ALL',
  '#general',
  '#eng',
  '#sales',
  '#product',
  '#deals',
  '#watercooler',
];

const CHANNEL_BADGE: Record<SlackChannel, string> = {
  '#general': 'text-sky-400 bg-sky-500/10 border-sky-500/25',
  '#eng': 'text-violet-400 bg-violet-500/10 border-violet-500/25',
  '#sales': 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  '#product': 'text-cyan-300 bg-cyan-500/10 border-cyan-500/25',
  '#deals': 'text-amber-300 bg-amber-500/12 border-amber-500/30',
  '#watercooler': 'text-orange-400 bg-orange-500/10 border-orange-500/25',
};

const STAGE_SHORT: Record<DealStage, string> = {
  'Outbound/Lead': 'Lead',
  Discovery: 'Disc',
  Demo: 'Demo',
  'Pilot/POC': 'POC',
  'Security & Legal': 'Sec/Leg',
  Negotiation: 'Nego',
  'Closed-Won': 'Won',
  'Closed-Lost': 'Lost',
};

const STAGE_BADGE: Record<DealStage, string> = {
  'Outbound/Lead': 'text-slate-300 bg-slate-800',
  Discovery: 'text-cyan-300 bg-cyan-500/15',
  Demo: 'text-sky-300 bg-sky-500/15',
  'Pilot/POC': 'text-indigo-300 bg-indigo-500/15',
  'Security & Legal': 'text-violet-300 bg-violet-500/18',
  Negotiation: 'text-amber-300 bg-amber-500/18',
  'Closed-Won': 'text-emerald-300 bg-emerald-500/20',
  'Closed-Lost': 'text-rose-300 bg-rose-500/20',
};

const DM_CAT_BADGE: Record<DirectMessage['category'], string> = {
  gossip: 'text-pink-300 bg-pink-500/15 border-pink-500/30',
  venting: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
  coordination: 'text-sky-300 bg-sky-500/15 border-sky-500/30',
  recruiter: 'text-rose-300 bg-rose-500/20 border-rose-500/35',
};

export const RightPanel: React.FC<RightPanelProps> = ({
  week,
  metrics,
  avgMorale,
  employees,
  activeCount,
  totalCount,
  messages,
  dailyMsgCount,
  directMessages,
  unreadDmCount,
  onMarkDmsRead,
  deals,
  repo,
  deliverables,
  dailyWork,
  totalWork,
  cost,
  hasLiveKey = false,
  onToggleMode,
  onSelectEmployee,
  compactMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<MainTab>('slack');

  // Slack state
  const [slackView, setSlackView] = useState<'public' | 'dms'>('public');
  const [activeChannel, setActiveChannel] = useState<'ALL' | SlackChannel>('ALL');
  const [activeDmThread, setActiveDmThread] = useState<string>('ALL');

  // CRM state
  const [crmSegment, setCrmSegment] = useState<'ALL' | DealSegment | 'BLOCKED' | 'WON'>('ALL');
  const [crmStageFilter, setCrmStageFilter] = useState<'ALL' | DealStage>('ALL');
  const [crmSearch, setCrmSearch] = useState('');

  // Repo state
  const [repoFilter, setRepoFilter] = useState<'ALL' | RepoName>('ALL');
  const [repoSubTab, setRepoSubTab] = useState<'prs' | 'commits' | 'incidents'>('prs');

  // Work state
  const [workSubTab, setWorkSubTab] = useState<'feed' | 'tasks'>('feed');

  const pipeline = useMemo(() => computePipelineSummary(deals), [deals]);

  const activeIncidentsCount = useMemo(
    () => repo.incidents.filter((i) => i.status !== 'resolved').length,
    [repo.incidents]
  );

  const filteredMessages = useMemo(
    () =>
      activeChannel === 'ALL'
        ? messages
        : messages.filter((m) => m.channel === activeChannel),
    [messages, activeChannel]
  );

  const dmThreads = useMemo(() => {
    const map = new Map<string, { id: string; label: string; count: number }>();
    for (const dm of directMessages) {
      const existing = map.get(dm.threadId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(dm.threadId, { id: dm.threadId, label: dm.threadLabel, count: 1 });
      }
    }
    return Array.from(map.values()).slice(0, 10);
  }, [directMessages]);

  const filteredDms = useMemo(
    () =>
      activeDmThread === 'ALL'
        ? directMessages
        : directMessages.filter((d) => d.threadId === activeDmThread),
    [directMessages, activeDmThread]
  );

  const filteredDeals = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    return deals
      .filter((d) => {
        if (crmSegment === 'WON') return d.stage === 'Closed-Won';
        if (crmSegment === 'BLOCKED')
          return d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost' && Boolean(d.blockedBy);
        if (crmSegment !== 'ALL' && d.segment !== crmSegment) return false;
        if (crmStageFilter !== 'ALL' && d.stage !== crmStageFilter) return false;
        if (crmStageFilter === 'ALL' && d.stage === 'Closed-Lost') {
          return false;
        }
        if (q && !d.account.toLowerCase().includes(q) && !d.ownerName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.valueUsd - a.valueUsd);
  }, [deals, crmSegment, crmStageFilter, crmSearch]);

  const filteredPrs = useMemo(
    () =>
      repoFilter === 'ALL' ? repo.prs : repo.prs.filter((p) => p.repo === repoFilter),
    [repo.prs, repoFilter]
  );

  const filteredCommits = useMemo(
    () =>
      repoFilter === 'ALL' ? repo.commits : repo.commits.filter((c) => c.repo === repoFilter),
    [repo.commits, repoFilter]
  );

  const filteredIncidents = useMemo(
    () =>
      repoFilter === 'ALL'
        ? repo.incidents
        : repo.incidents.filter((i) => i.repo === repoFilter),
    [repo.incidents, repoFilter]
  );

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active' || e.status === 'promoted'),
    [employees]
  );
  const flightRiskCount = useMemo(
    () => activeEmployees.filter((e) => e.flightRiskHinted || (e.poachRisk ?? 0) >= 60).length,
    [activeEmployees]
  );

  return (
    <aside className="flex h-full w-full flex-col border-t border-slate-800/90 bg-[#0c0f17] md:border-t-0 md:border-l">
      {/* 1. Compact Series A Top KPI Strip (Always Visible) */}
      <div
        className={`shrink-0 border-b border-slate-800/80 ${
          compactMode ? 'px-2 py-1.5' : 'px-3 py-2'
        }`}
      >
        <div className={`grid grid-cols-4 ${compactMode ? 'gap-1' : 'gap-1.5'}`}>
          <KpiBar
            label="ARR"
            value={`$${(metrics.arrUsd / 1_000_000).toFixed(2)}M`}
            percent={Math.min(100, (metrics.arrUsd / metrics.targetArrUsd) * 100)}
            barColor="bg-emerald-400"
            sub={`Goal $${(metrics.targetArrUsd / 1_000_000).toFixed(0)}M`}
            compact={compactMode}
          />
          <KpiBar
            label="RUNWAY"
            value={`${metrics.runwayMonths.toFixed(1)}m`}
            percent={Math.min(100, (metrics.runwayMonths / 24) * 100)}
            barColor={metrics.runwayMonths > 12 ? 'bg-sky-400' : 'bg-amber-400'}
            sub={`$${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo`}
            compact={compactMode}
          />
          <KpiBar
            label="PIPE"
            value={`$${(pipeline.openUsd / 1_000_000).toFixed(1)}M`}
            percent={Math.min(100, (pipeline.openUsd / 14_000_000) * 100)}
            barColor="bg-indigo-400"
            sub={`${pipeline.openCount} opps`}
            compact={compactMode}
          />
          <KpiBar
            label="MORALE"
            value={`${Math.round(avgMorale)}%`}
            percent={Math.max(0, Math.min(100, avgMorale))}
            barColor={
              avgMorale >= 68
                ? 'bg-emerald-400'
                : avgMorale >= 50
                ? 'bg-amber-400'
                : 'bg-rose-500'
            }
            sub={`${activeCount} staff`}
            compact={compactMode}
          />
        </div>
      </div>

      {/* 2. Primary Right-HUD Tab Switcher */}
      <div className="flex shrink-0 items-center gap-1 border-b border-slate-800/80 bg-[#090c13] px-2 py-1.5">
        <TabButton
          active={activeTab === 'slack'}
          onClick={() => setActiveTab('slack')}
          icon={<Hash className="h-3 w-3 text-sky-400" />}
          label="Slack"
          badge={
            unreadDmCount > 0 ? (
              <span className="rounded-full bg-violet-500 px-1 font-mono text-[8.5px] font-bold text-white">
                {unreadDmCount > 9 ? '9+' : unreadDmCount}
              </span>
            ) : undefined
          }
        />
        <TabButton
          active={activeTab === 'crm'}
          onClick={() => setActiveTab('crm')}
          icon={<Briefcase className="h-3 w-3 text-emerald-400" />}
          label="CRM"
        />
        <TabButton
          active={activeTab === 'repo'}
          onClick={() => setActiveTab('repo')}
          icon={<GitPullRequest className="h-3 w-3 text-violet-400" />}
          label="Repo"
          badge={
            activeIncidentsCount > 0 ? (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
            ) : undefined
          }
        />
        <TabButton
          active={activeTab === 'work'}
          onClick={() => setActiveTab('work')}
          icon={<Activity className="h-3 w-3 text-amber-400" />}
          label="Work"
        />
        <TabButton
          active={activeTab === 'biz'}
          onClick={() => setActiveTab('biz')}
          icon={<Building2 className="h-3 w-3 text-cyan-400" />}
          label="Biz"
        />
      </div>

      {/* 3. Active Tab Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* ==================== SLACK + PRIVATE DMs TAB ==================== */}
        {activeTab === 'slack' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Public vs Private DMs Sub-Switcher */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/70 bg-[#0b0f18] px-2.5 py-1.5">
              <div className="flex items-center gap-1 rounded-md bg-slate-900/90 p-0.5">
                <button
                  onClick={() => setSlackView('public')}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    slackView === 'public'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Hash className="h-3 w-3 text-sky-400" />
                  <span>Channels</span>
                </button>
                <button
                  onClick={() => {
                    setSlackView('dms');
                    onMarkDmsRead();
                  }}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    slackView === 'dms'
                      ? 'bg-violet-600/80 text-white'
                      : 'text-violet-300/80 hover:bg-violet-500/15 hover:text-violet-200'
                  }`}
                >
                  <MessageSquareLock className="h-3 w-3" />
                  <span>Private DMs</span>
                  {unreadDmCount > 0 && slackView !== 'dms' && (
                    <span className="rounded-full bg-violet-500 px-1 font-mono text-[8.5px] font-bold text-white">
                      {unreadDmCount}
                    </span>
                  )}
                </button>
              </div>
              <span className="font-mono text-[9.5px] text-slate-400">
                {slackView === 'public'
                  ? `${dailyMsgCount} today`
                  : `${directMessages.length} whispers`}
              </span>
            </div>

            {slackView === 'public' ? (
              <>
                <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800/60 px-2.5 py-1.5 no-scrollbar">
                  {CHANNELS.map((ch) => (
                    <button
                      key={ch}
                      onClick={() => setActiveChannel(ch)}
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] transition ${
                        activeChannel === ch
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                      }`}
                    >
                      {ch === 'ALL' ? 'all' : ch}
                    </button>
                  ))}
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 py-2">
                  {filteredMessages.length === 0 ? (
                    <div className="py-8 text-center font-mono text-xs text-slate-500">
                      Waiting for Slack messages...
                    </div>
                  ) : (
                    filteredMessages.slice(0, 80).map((m) => (
                      <div
                        key={m.id}
                        onClick={() => onSelectEmployee(m.senderId)}
                        className="group cursor-pointer rounded-lg border border-slate-800/70 bg-[#101521]/90 px-2.5 py-1.5 transition hover:border-slate-700 hover:bg-[#141b2a]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[11.5px] font-semibold text-slate-100">
                              {m.senderName}
                            </span>
                            <span className="hidden truncate text-[9.5px] text-slate-500 sm:inline">
                              {m.senderRole}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`rounded border px-1 py-0.2 font-mono text-[8.5px] ${
                                CHANNEL_BADGE[m.channel]
                              }`}
                            >
                              {m.channel}
                            </span>
                            <span className="font-mono text-[8.5px] text-slate-500">
                              {m.timestamp}
                            </span>
                          </div>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-200">
                          {m.message}
                        </p>
                        {(m.reactions?.length ||
                          m.outputDelta !== 0 ||
                          m.visibilityDelta !== 0 ||
                          m.moraleDelta !== 0 ||
                          m.dealDelta !== 0) && (
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              {m.reactions?.map((rx, idx) => (
                                <span
                                  key={idx}
                                  className="rounded-full border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.2 text-[9.5px] text-slate-300"
                                >
                                  {rx.emoji} {rx.count}
                                </span>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
                              {m.outputDelta !== 0 && (
                                <span
                                  className={
                                    m.outputDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                                  }
                                >
                                  OUT {m.outputDelta > 0 ? `+${m.outputDelta}` : m.outputDelta}
                                </span>
                              )}
                              {m.visibilityDelta !== 0 && (
                                <span className="text-pink-400">
                                  VIS{' '}
                                  {m.visibilityDelta > 0
                                    ? `+${m.visibilityDelta}`
                                    : m.visibilityDelta}
                                </span>
                              )}
                              {m.moraleDelta !== 0 && (
                                <span
                                  className={
                                    m.moraleDelta > 0 ? 'text-sky-400' : 'text-amber-400'
                                  }
                                >
                                  MOR {m.moraleDelta > 0 ? `+${m.moraleDelta}` : m.moraleDelta}
                                </span>
                              )}
                              {m.dealDelta !== 0 && (
                                <span
                                  className={
                                    m.dealDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
                                  }
                                >
                                  CRM{' '}
                                  {m.dealDelta > 0
                                    ? `+$${Math.round(m.dealDelta / 1000)}k`
                                    : `-$${Math.abs(Math.round(m.dealDelta / 1000))}k`}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              /* GOD'S-EYE PRIVATE DMs SECTION */
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-violet-500/30 bg-violet-950/35 px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-violet-200">
                    <Lock className="h-3 w-3 text-violet-400" />
                    <span>GOD&apos;S-EYE PRIVATE DMs</span>
                  </div>
                  <span className="flex items-center gap-1 rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-violet-200">
                    <EyeOff className="h-2.5 w-2.5" />
                    HIDDEN FROM CEO
                  </span>
                </div>

                {/* DM Thread filter pills */}
                <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800/70 px-2.5 py-1.5 no-scrollbar">
                  <button
                    onClick={() => setActiveDmThread('ALL')}
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] transition ${
                      activeDmThread === 'ALL'
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All ({directMessages.length})
                  </button>
                  {dmThreads.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setActiveDmThread(t.id)}
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] transition ${
                        activeDmThread === t.id
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 py-2">
                  {filteredDms.length === 0 ? (
                    <div className="py-8 text-center font-mono text-xs text-slate-500">
                      No private whispers yet...
                    </div>
                  ) : (
                    filteredDms.slice(0, 70).map((dm) => (
                      <div
                        key={dm.id}
                        onClick={() => onSelectEmployee(dm.senderId)}
                        className="cursor-pointer rounded-lg border border-violet-500/25 bg-[#131024]/90 px-2.5 py-2 transition hover:border-violet-400/45 hover:bg-[#191430]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Lock className="h-2.5 w-2.5 shrink-0 text-violet-400" />
                            <span className="truncate font-mono text-[10px] font-bold text-violet-200">
                              {dm.threadLabel}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`rounded border px-1 py-0.2 font-mono text-[8px] font-semibold uppercase ${
                                DM_CAT_BADGE[dm.category]
                              }`}
                            >
                              {dm.category === 'recruiter' ? 'FLIGHT RISK' : dm.category}
                            </span>
                            <span className="font-mono text-[8.5px] text-slate-500">
                              {dm.timestamp}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-slate-200">
                          <span className="font-semibold text-white">
                            {dm.senderName.split(' ')[0]}:
                          </span>{' '}
                          {dm.message}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== CRM / PIPELINE TAB ==================== */}
        {activeTab === 'crm' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Top Pipeline Summary */}
            <div className="shrink-0 space-y-2 border-b border-slate-800/80 bg-[#0a0e17] px-2.5 py-2">
              <div className="grid grid-cols-4 gap-1.5 font-mono">
                <MiniStat
                  label="OPEN PIPE"
                  value={`$${(pipeline.openUsd / 1_000_000).toFixed(2)}M`}
                  sub={`${pipeline.openCount} active`}
                  accent="text-emerald-300"
                />
                <MiniStat
                  label="WEIGHTED"
                  value={`$${(pipeline.weightedUsd / 1_000_000).toFixed(2)}M`}
                  sub={`${(pipeline.openUsd / Math.max(1, metrics.arrUsd)).toFixed(1)}x ARR`}
                  accent="text-sky-300"
                />
                <MiniStat
                  label="WIN RATE"
                  value={`${pipeline.winRatePct.toFixed(0)}%`}
                  sub={`${pipeline.wonCount}W / ${pipeline.lostCount}L`}
                  accent="text-amber-300"
                />
                <MiniStat
                  label="AVG CYCLE"
                  value={`${pipeline.avgCycleDays}d`}
                  sub={`${pipeline.blockedCount} blocked`}
                  accent={pipeline.blockedCount > 0 ? 'text-rose-300' : 'text-slate-200'}
                />
              </div>

              {/* Compact Interactive Stage Funnel */}
              <div className="grid grid-cols-6 gap-1">
                {ACTIVE_STAGES.map((st) => {
                  const info = pipeline.byStage[st];
                  const selected = crmStageFilter === st;
                  return (
                    <button
                      key={st}
                      onClick={() => setCrmStageFilter(selected ? 'ALL' : st)}
                      className={`rounded border px-1 py-1 text-center font-mono transition ${
                        selected
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-slate-800 bg-[#101521] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                      title={`${st}: ${info.count} opps ($${(info.usd / 1_000_000).toFixed(2)}M)`}
                    >
                      <div className="truncate text-[8px] font-semibold">{STAGE_SHORT[st]}</div>
                      <div className="text-[10px] font-bold text-slate-100">{info.count}</div>
                      <div className="text-[8px] text-emerald-400">
                        ${(info.usd / 1_000_000).toFixed(1)}M
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Segment Filters + Search */}
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      ['ALL', 'All'],
                      ['Enterprise', 'Ent'],
                      ['Mid-Market', 'MM'],
                      ['SMB', 'SMB'],
                      ['BLOCKED', `Blocked (${pipeline.blockedCount})`],
                      ['WON', 'Won'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      onClick={() => setCrmSegment(val)}
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] transition ${
                        crmSegment === val
                          ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="relative ml-auto w-24 shrink-0 sm:w-28">
                  <Search className="pointer-events-none absolute top-1/2 left-1.5 h-2.5 w-2.5 -translate-y-1/2 text-slate-500" />
                  <input
                    value={crmSearch}
                    onChange={(e) => setCrmSearch(e.target.value)}
                    placeholder="Filter..."
                    className="w-full rounded border border-slate-800 bg-slate-950 py-0.5 pr-1.5 pl-5 font-mono text-[9.5px] text-slate-200 placeholder-slate-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Filterable Deal Feed */}
            <div className="flex-1 space-y-1 overflow-y-auto px-2.5 py-2">
              {filteredDeals.slice(0, 65).map((deal) => (
                <div
                  key={deal.id}
                  onClick={() => onSelectEmployee(deal.ownerId)}
                  className="cursor-pointer rounded-md border border-slate-800/65 bg-[#101521]/80 px-2.5 py-1.5 transition hover:border-slate-700 hover:bg-[#141b2a]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`shrink-0 rounded px-1 py-0.2 font-mono text-[8px] font-bold ${
                          deal.segment === 'Enterprise'
                            ? 'bg-amber-500/20 text-amber-300'
                            : deal.segment === 'Mid-Market'
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {deal.segment === 'Enterprise'
                          ? 'ENT'
                          : deal.segment === 'Mid-Market'
                          ? 'MM'
                          : 'SMB'}
                      </span>
                      <span className="truncate text-[11px] font-semibold text-slate-100">
                        {deal.account}
                      </span>
                      {deal.dealType !== 'New Logo' && (
                        <span className="shrink-0 font-mono text-[8.5px] text-cyan-300">
                          {deal.dealType === 'Expansion' ? 'EXP' : 'REN'}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono text-[10.5px] font-bold text-white">
                        ${Math.round(deal.valueUsd / 1000)}k
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.2 font-mono text-[8.5px] font-medium ${
                          STAGE_BADGE[deal.stage]
                        }`}
                      >
                        {deal.stage}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          deal.stage === 'Closed-Won'
                            ? 'bg-emerald-400'
                            : deal.blockedBy
                            ? 'bg-rose-400'
                            : 'bg-sky-400'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, deal.progress))}%` }}
                      />
                    </div>
                    <span className="font-mono text-[8.5px] text-slate-500">
                      {deal.ownerName.split(' ')[0]} · {deal.cycleDays}d
                    </span>
                  </div>
                  {deal.blockedBy && (
                    <div className="mt-1 flex items-center gap-1 font-mono text-[8.5px] text-rose-300">
                      <ShieldAlert className="h-2.5 w-2.5" />
                      <span>Blocked on {deal.blockedBy} PR merge</span>
                    </div>
                  )}
                </div>
              ))}
              {filteredDeals.length > 65 && (
                <div className="py-1.5 text-center font-mono text-[9.5px] text-slate-500">
                  Showing top 65 of {filteredDeals.length} matching opportunities
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== REPO / GITHUB TAB ==================== */}
        {activeTab === 'repo' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Repo selector + sub-tabs */}
            <div className="shrink-0 space-y-1.5 border-b border-slate-800/80 bg-[#0a0e17] px-2.5 py-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                <button
                  onClick={() => setRepoFilter('ALL')}
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] ${
                    repoFilter === 'ALL'
                      ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-500/40'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  all repos
                </button>
                {REPO_NAMES.map((r) => (
                  <button
                    key={r}
                    onClick={() => setRepoFilter(r)}
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] ${
                      repoFilter === r
                        ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-500/40'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    ['prs', `PRs (${filteredPrs.length})`],
                    ['commits', `Commits & Deploys`],
                    ['incidents', `Incidents (${activeIncidentsCount} active)`],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setRepoSubTab(k)}
                    className={`flex-1 rounded py-1 font-mono text-[9.5px] font-semibold transition ${
                      repoSubTab === k
                        ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 py-2">
              {repoSubTab === 'prs' &&
                filteredPrs.map((pr) => (
                  <div
                    key={pr.id}
                    onClick={() => onSelectEmployee(pr.authorId)}
                    className="cursor-pointer rounded-lg border border-slate-800/70 bg-[#101521]/85 px-2.5 py-2 transition hover:border-slate-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-violet-300">
                          #{pr.number}
                        </span>
                        <span className="rounded bg-slate-800 px-1 py-0.2 font-mono text-[8.5px] text-slate-300">
                          {pr.repo}
                        </span>
                        {pr.businessTag && (
                          <span
                            className={`rounded px-1 py-0.2 font-mono text-[8px] font-bold ${
                              pr.businessTag === 'SSO/SOC2' || pr.businessTag === 'RBAC/Audit'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {pr.businessTag}
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.2 font-mono text-[8.5px] font-bold uppercase ${
                          pr.status === 'merged'
                            ? 'bg-violet-500/25 text-violet-200'
                            : pr.status === 'blocked'
                            ? 'bg-rose-500/20 text-rose-300'
                            : pr.status === 'in_review'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {pr.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-medium leading-snug text-slate-100">
                      {pr.title}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] text-slate-400">
                      <span>
                        {pr.authorName.split(' ')[0]} → rev:{pr.reviewerName.split(' ')[0]}
                      </span>
                      <div className="flex items-center gap-2">
                        <span>
                          <span className="text-emerald-400">+{pr.additions}</span>{' '}
                          <span className="text-rose-400">-{pr.deletions}</span>
                        </span>
                        <span
                          className={
                            pr.ciStatus === 'passing'
                              ? 'text-emerald-400'
                              : pr.ciStatus === 'failing'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }
                        >
                          CI:{pr.ciStatus}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}

              {repoSubTab === 'commits' && (
                <>
                  <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    Recent Production Deploys
                  </div>
                  <div className="space-y-1">
                    {repo.deploys.slice(0, 6).map((dep) => (
                      <div
                        key={dep.id}
                        className="flex items-center justify-between rounded-md border border-emerald-500/20 bg-emerald-950/20 px-2.5 py-1.5 font-mono text-[10px]"
                      >
                        <div className="flex items-center gap-1.5">
                          <Rocket className="h-3 w-3 text-emerald-400" />
                          <span className="font-bold text-emerald-200">{dep.repo}</span>
                          <span className="text-slate-300">{dep.version}</span>
                        </div>
                        <span className="text-[9px] text-slate-400">
                          {dep.deployerName.split(' ')[0]} · {dep.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    Live Commit Stream
                  </div>
                  <div className="space-y-1">
                    {filteredCommits.slice(0, 20).map((c) => (
                      <div
                        key={c.id}
                        onClick={() => onSelectEmployee(c.authorId)}
                        className="cursor-pointer rounded-md border border-slate-800/70 bg-[#101521]/80 px-2.5 py-1.5 hover:border-slate-700"
                      >
                        <div className="flex items-center justify-between font-mono text-[9.5px]">
                          <span className="flex items-center gap-1 text-sky-300">
                            <GitCommitHorizontal className="h-3 w-3" />
                            {c.sha} · <span className="text-slate-300">{c.repo}</span>
                          </span>
                          <span className="text-[8.5px] text-slate-500">{c.timestamp}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] text-slate-200">
                          {c.message}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {repoSubTab === 'incidents' &&
                filteredIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    onClick={() => onSelectEmployee(inc.ownerId)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-2 ${
                      inc.status === 'resolved'
                        ? 'border-slate-800/80 bg-[#101521]/70'
                        : 'border-rose-500/45 bg-rose-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[9.5px]">
                      <div className="flex items-center gap-1.5">
                        <AlertOctagon
                          className={`h-3.5 w-3.5 ${
                            inc.status === 'resolved' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        />
                        <span className="font-bold text-white">{inc.code}</span>
                        <span
                          className={`rounded px-1 py-0.2 text-[8.5px] font-bold ${
                            inc.severity === 'P0'
                              ? 'bg-rose-500 text-white'
                              : inc.severity === 'P1'
                              ? 'bg-amber-500/25 text-amber-200'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span className="text-slate-400">{inc.repo}</span>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.2 text-[8.5px] font-bold uppercase ${
                          inc.status === 'resolved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : inc.status === 'mitigating'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/25 text-rose-200'
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-slate-100">{inc.title}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[9px] text-slate-400">
                      <span>Owner: {inc.ownerName.split(' ')[0]}</span>
                      <span>
                        SLA {inc.uptimeImpact.toFixed(2)}% · +{inc.ticketSpike} tickets
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ==================== LIVE WORK & DELIVERABLES TAB ==================== */}
        {activeTab === 'work' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Daily + Cumulative Counters */}
            <div className="shrink-0 space-y-2 border-b border-slate-800/80 bg-[#0a0e17] px-2.5 py-2">
              <div className="grid grid-cols-3 gap-1.5 font-mono">
                <CounterTile
                  label="PRs MERGED"
                  today={dailyWork.prsMerged}
                  total={totalWork.prsMerged}
                  accent="text-violet-300"
                />
                <CounterTile
                  label="DEPLOYS"
                  today={dailyWork.deploysShipped}
                  total={totalWork.deploysShipped}
                  accent="text-sky-300"
                />
                <CounterTile
                  label="BUGS FIXED"
                  today={dailyWork.bugsFixed}
                  total={totalWork.bugsFixed}
                  accent="text-emerald-300"
                />
                <CounterTile
                  label="OUTBOUND"
                  today={dailyWork.outboundSent}
                  total={totalWork.outboundSent}
                  accent="text-cyan-300"
                />
                <CounterTile
                  label="DEMOS"
                  today={dailyWork.demosCompleted}
                  total={totalWork.demosCompleted}
                  accent="text-amber-300"
                />
                <CounterTile
                  label="CLOSED ARR"
                  today={`$${Math.round(dailyWork.dealsClosedArrUsd / 1000)}k`}
                  total={`$${Math.round(totalWork.dealsClosedArrUsd / 1000)}k`}
                  accent="text-emerald-400"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setWorkSubTab('feed')}
                  className={`flex-1 rounded py-1 font-mono text-[9.5px] font-semibold transition ${
                    workSubTab === 'feed'
                      ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Deliverables Feed ({deliverables.length})
                </button>
                <button
                  onClick={() => setWorkSubTab('tasks')}
                  className={`flex-1 rounded py-1 font-mono text-[9.5px] font-semibold transition ${
                    workSubTab === 'tasks'
                      ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Active Tasks ({activeEmployees.length})
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 py-2">
              {workSubTab === 'feed' ? (
                deliverables.length === 0 ? (
                  <div className="py-8 text-center font-mono text-xs text-slate-500">
                    Tracking live commits, PRs, demos, and closed ARR...
                  </div>
                ) : (
                  deliverables.slice(0, 60).map((del) => (
                    <div
                      key={del.id}
                      onClick={() => onSelectEmployee(del.employeeId)}
                      className="cursor-pointer rounded-md border border-slate-800/70 bg-[#101521]/85 px-2.5 py-1.5 hover:border-slate-700"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-100">
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                          {del.employeeName}
                        </span>
                        <span className="font-mono text-[8.5px] text-slate-500">
                          {del.timestamp}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] leading-snug text-slate-300">
                        {del.summary}
                        {del.valueUsd && (
                          <span className="ml-1.5 font-mono font-bold text-emerald-400">
                            +${Math.round(del.valueUsd / 1000)}k
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )
              ) : (
                activeEmployees.map((emp) => (
                  <div
                    key={emp.id}
                    onClick={() => onSelectEmployee(emp.id)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 hover:border-slate-700 ${
                      emp.disengaged
                        ? 'border-indigo-500/35 bg-indigo-950/20'
                        : 'border-slate-800/70 bg-[#101521]/85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold text-slate-100">
                        {emp.name}{' '}
                        <span className="font-normal text-slate-400">· {emp.role}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1 font-mono text-[9px]">
                        {emp.disengaged && (
                          <span className="rounded bg-indigo-500/25 px-1 py-0.2 font-bold text-indigo-200">
                            TRAPPED
                          </span>
                        )}
                        {emp.leaveUntilWeek && week < emp.leaveUntilWeek && (
                          <span className="rounded bg-sky-500/25 px-1 py-0.2 font-bold text-sky-200">
                            LEAVE
                          </span>
                        )}
                        <span className="font-bold text-sky-300">
                          {Math.round(emp.currentTask?.progress ?? 0)}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[9.5px] text-slate-400">
                      <span className="truncate text-slate-300">
                        {emp.leaveUntilWeek && week < emp.leaveUntilWeek
                          ? emp.leaveReason || `On Leave until W${emp.leaveUntilWeek}`
                          : emp.currentTask?.title ?? 'Syncing with team...'}
                      </span>
                      <span className="shrink-0 font-mono text-[8.5px] text-slate-500">
                        SC {emp.switchingCost}
                        {emp.visaLocked ? ' · Visa' : ''}
                        {emp.caregiver ? ' · 5:15p' : ''}
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          emp.disengaged ? 'bg-indigo-400' : 'bg-sky-400'
                        }`}
                        style={{
                          width: `${Math.max(4, Math.min(100, emp.currentTask?.progress ?? 12))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== COMPANY / BIZ TAB ==================== */}
        {activeTab === 'biz' && (
          <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5">
            <div className="rounded-lg border border-slate-800 bg-[#101521]/90 p-2.5">
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Series A Core Financials</span>
                <span className="text-emerald-400">Series B Bar: $5.0M</span>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono">
                <BizRow
                  label="Current ARR"
                  value={`$${(metrics.arrUsd / 1_000_000).toFixed(2)}M`}
                  tone="text-emerald-300"
                />
                <BizRow
                  label="Cash Balance"
                  value={`$${(metrics.cashUsd / 1_000_000).toFixed(2)}M`}
                  tone="text-sky-300"
                />
                <BizRow
                  label="Monthly Burn"
                  value={`$${Math.round(metrics.monthlyBurnUsd / 1000)}k/mo`}
                  tone="text-amber-300"
                />
                <BizRow
                  label="Runway"
                  value={`${metrics.runwayMonths.toFixed(1)} months`}
                  tone={metrics.runwayMonths > 12 ? 'text-sky-300' : 'text-rose-400'}
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#101521]/90 p-2.5">
              <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Customer Health &amp; Reliability
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono">
                <BizRow
                  label="B2B Customers"
                  value={`${metrics.activeCustomers}`}
                  tone="text-white"
                />
                <BizRow
                  label="Net Retention (NRR)"
                  value={`${metrics.nrrPct.toFixed(1)}%`}
                  tone={metrics.nrrPct >= 115 ? 'text-emerald-300' : 'text-amber-300'}
                />
                <BizRow
                  label="Logo Churn (Ann.)"
                  value={`${metrics.logoChurnPct.toFixed(1)}%`}
                  tone={metrics.logoChurnPct <= 5.5 ? 'text-emerald-300' : 'text-rose-400'}
                />
                <BizRow
                  label="Product Uptime / SLA"
                  value={`${metrics.uptimePct.toFixed(2)}%`}
                  tone={metrics.uptimePct >= 99.9 ? 'text-emerald-300' : 'text-rose-400'}
                />
                <BizRow
                  label="Open Support Tickets"
                  value={`${metrics.openTickets}`}
                  tone={metrics.openTickets <= 18 ? 'text-slate-100' : 'text-amber-300'}
                />
                <BizRow
                  label="Blocked Ent. Pipe"
                  value={`$${Math.round(pipeline.blockedUsd / 1000)}k`}
                  tone={pipeline.blockedCount > 0 ? 'text-rose-300' : 'text-emerald-300'}
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#101521]/90 p-2.5">
              <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <TrendingUp className="h-3 w-3 text-sky-400" />
                <span>Org Dynamics → Business Ripple</span>
              </div>
              <div className="space-y-2">
                <GaugeBar label="Engineering Velocity" value={metrics.engVelocity} color="bg-violet-400" />
                <GaugeBar label="Pipeline Velocity" value={metrics.pipelineVelocity} color="bg-emerald-400" />
                <GaugeBar label="Org Morale Index" value={Math.round(avgMorale)} color="bg-sky-400" />
              </div>
              <div className="mt-2.5 space-y-1 border-t border-slate-800 pt-2 font-mono text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Active Flight-Risk Staff (DMs)</span>
                  <span className={flightRiskCount > 0 ? 'font-bold text-amber-300' : 'text-emerald-300'}>
                    {flightRiskCount} flagged
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Trapped Quiet-Quitting Staff</span>
                  <span
                    className={
                      activeEmployees.some((e) => e.disengaged)
                        ? 'font-bold text-indigo-300'
                        : 'text-emerald-300'
                    }
                  >
                    {activeEmployees.filter((e) => e.disengaged).length} disengaged
                  </span>
                </div>
                {(metrics.knowledgeLossWeeks ?? 0) > 0 && (
                  <div className="flex items-center justify-between text-rose-300">
                    <span>Knowledge-Loss Drag</span>
                    <span className="font-bold">
                      {metrics.knowledgeLossWeeks}w left ({metrics.knowledgeLossSource?.split(' ')[0] || 'Staff'})
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Mandatory HUD / Parameter Badge */}
      <div
        className={`shrink-0 border-t border-slate-800/80 bg-[#080a10] ${
          compactMode ? 'px-2 py-1' : 'px-3 py-2'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border border-slate-800/90 bg-[#0e131e] font-mono ${
            compactMode ? 'px-2 py-1 text-[9.5px]' : 'px-2.5 py-1.5 text-[10.5px]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1 text-slate-300">
            <Cpu className="h-3 w-3 shrink-0 text-sky-400 lg:h-3.5 lg:w-3.5" />
            <span className="truncate font-semibold text-white">{cost.modelName}</span>
            {!compactMode && (
              <button
                type="button"
                disabled={!hasLiveKey || !onToggleMode}
                onClick={onToggleMode}
                title={
                  hasLiveKey
                    ? cost.mode === 'live'
                      ? 'Switch to $0.00 Frontier Demo Replay seed'
                      : 'Switch to Live Gemini API mode'
                    : 'Pre-baked $0.00 Frontier Demo Replay seed'
                }
                className={`shrink-0 rounded px-1.5 py-0.2 text-[9px] uppercase transition ${
                  cost.mode === 'live'
                    ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                } ${hasLiveKey && onToggleMode ? 'cursor-pointer ring-1 ring-inset ring-current/30' : 'cursor-default'}`}
              >
                {cost.mode === 'live' ? 'LIVE API' : 'REPLAY $0'}
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 text-slate-400 lg:gap-2.5">
            <span>
              W<strong className="text-slate-100">{week}/24</strong>
            </span>
            <span>
              <strong className="text-slate-100">
                {activeCount}/{totalCount}
              </strong>
            </span>
            <span className="text-emerald-400">${cost.estimatedUsd.toFixed(4)}</span>
          </div>
        </div>
      </div>
    </aside>
  );
};

const TabButton: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: React.ReactNode;
}> = ({ active, onClick, icon, label, badge }) => (
  <button
    onClick={onClick}
    className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-semibold transition ${
      active
        ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-700'
        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
    }`}
  >
    {icon}
    <span>{label}</span>
    {badge}
  </button>
);

const KpiBar: React.FC<{
  label: string;
  value: string;
  percent: number;
  barColor: string;
  sub: string;
  compact?: boolean;
}> = ({ label, value, percent, barColor, sub, compact }) => (
  <div
    className={`rounded-lg border border-slate-800/70 bg-[#101521]/80 ${
      compact ? 'px-1.5 py-1' : 'px-2 py-1.5'
    }`}
  >
    <div className="flex items-baseline justify-between gap-1">
      <span className="font-mono text-[8.5px] font-semibold tracking-wider text-slate-400">
        {label}
      </span>
      <span className="font-mono text-[10.5px] font-bold text-white">{value}</span>
    </div>
    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
      />
    </div>
    {!compact && <div className="mt-0.5 truncate font-mono text-[8.5px] text-slate-500">{sub}</div>}
  </div>
);

const MiniStat: React.FC<{
  label: string;
  value: string;
  sub: string;
  accent: string;
}> = ({ label, value, sub, accent }) => (
  <div className="rounded-md border border-slate-800/80 bg-[#101521] px-1.5 py-1">
    <div className="text-[8px] font-semibold text-slate-500">{label}</div>
    <div className={`text-[11px] font-bold ${accent}`}>{value}</div>
    <div className="truncate text-[8px] text-slate-500">{sub}</div>
  </div>
);

const CounterTile: React.FC<{
  label: string;
  today: number | string;
  total: number | string;
  accent: string;
}> = ({ label, today, total, accent }) => (
  <div className="rounded-md border border-slate-800/80 bg-[#101521] px-2 py-1.5">
    <div className="text-[8px] font-semibold text-slate-500">{label}</div>
    <div className="mt-0.5 flex items-baseline justify-between">
      <span className={`text-xs font-bold ${accent}`}>{today}</span>
      <span className="text-[8.5px] text-slate-500">tot {total}</span>
    </div>
  </div>
);

const BizRow: React.FC<{ label: string; value: string; tone: string }> = ({
  label,
  value,
  tone,
}) => (
  <div className="rounded bg-slate-900/80 px-2 py-1.5">
    <div className="text-[9px] text-slate-500">{label}</div>
    <div className={`text-xs font-bold ${tone}`}>{value}</div>
  </div>
);

const GaugeBar: React.FC<{ label: string; value: number; color: string }> = ({
  label,
  value,
  color,
}) => (
  <div>
    <div className="mb-0.5 flex justify-between font-mono text-[10px]">
      <span className="text-slate-300">{label}</span>
      <span className="font-bold text-white">{value}/100</span>
    </div>
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className={`h-full rounded-full transition-all duration-300 ${color}`}
        style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
      />
    </div>
  </div>
);
