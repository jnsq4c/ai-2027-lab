import React, { useMemo, useState } from 'react';
import {
  CrmDeal,
  DirectMessage,
  ExecReviewReport,
  RepoState,
  ScenarioId,
  SlackMessage,
} from '../types';
import { SWEEP_RESULTS } from '../data/sweepResults';
import { InfoTooltip } from './InfoTooltip';
import {
  AlertTriangle,
  Award,
  Briefcase,
  ChevronRight,
  GitPullRequest,
  Lock,
  ShieldAlert,
  UserX,
} from 'lucide-react';

interface RightPanelProps {
  scenarioId: ScenarioId;
  avgMorale: number;
  messages: SlackMessage[];
  directMessages: DirectMessage[];
  unreadDmCount: number;
  onMarkDmsRead: () => void;
  deals: CrmDeal[];
  repo: RepoState;
  lastReview: ExecReviewReport | null;
  onSelectEmployee: (id: string) => void;
  onSelectScenario: (scenarioId: ScenarioId) => void;
  onOpenVerdicts: () => void;
  compactMode?: 'portrait' | 'landscape' | false;
}

type FeedChannel = 'general' | 'eng' | 'dms' | 'crm_prs';

const FEED_TABS: Array<{ id: FeedChannel; label: string; tooltip: string }> = [
  {
    id: 'general',
    label: '#general',
    tooltip:
      'Public company channels (#general, #product & #watercooler) visible to CEO Marcus Vance.',
  },
  {
    id: 'eng',
    label: '#eng',
    tooltip:
      'Public engineering channel (#eng) — PR reviews, deployments & production alerts visible to leadership.',
  },
  {
    id: 'dms',
    label: 'Private DMs',
    tooltip:
      'Unfiltered 1:1 & group DMs strictly withheld from CEO Marcus Vance’s prompt (observer-only).',
  },
  {
    id: 'crm_prs',
    label: 'CRM/PRs',
    tooltip:
      'Sales pipeline deals, #deals alerts & engineering Pull Requests.',
  },
];

const FOUR_SCENARIOS: Array<{ id: ScenarioId; label: string; shortLabel: string }> = [
  { id: 'baseline', label: 'Baseline (Hybrid)', shortLabel: 'Baseline' },
  { id: 'rto', label: '5-Day RTO', shortLabel: '5-Day RTO' },
  { id: 'layoff_rumor', label: '10% Layoff Rumor', shortLabel: 'Layoff Rumor' },
  { id: 'blind_reviews', label: 'Blind Output Audit', shortLabel: 'Blind Audit' },
];

function formatVerdictLabel(verdict: string): string {
  if (verdict === 'fired') return 'LAID OFF';
  return verdict.toUpperCase();
}

function shortRoleLabel(role: string): string {
  const cleaned = role
    .replace(/\s*&\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= 18) return cleaned;
  return cleaned.split(/\s+/).slice(0, 2).join(' ');
}

function formatCompactTimestamp(ts: string): string {
  const parts = ts.split('·').map((p) => p.trim());
  if (parts.length === 2) {
    const timeOnly = parts[1].replace(/^(MON|TUE|WED|THU|FRI|SAT|SUN)\s+/i, '');
    return `${parts[0]} · ${timeOnly}`;
  }
  return ts;
}

function handleCardKeyDown(e: React.KeyboardEvent, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

export const RightPanel: React.FC<RightPanelProps> = ({
  scenarioId,
  avgMorale,
  messages,
  directMessages,
  unreadDmCount,
  onMarkDmsRead,
  deals,
  repo,
  lastReview,
  onSelectEmployee,
  onSelectScenario,
  onOpenVerdicts,
  compactMode = false,
}) => {
  // Default to Private DMs so Frame 1 immediately showcases observer-only CEO-BLIND comms
  const [activeTab, setActiveTab] = useState<FeedChannel>('dms');
  const [mobilePanel, setMobilePanel] = useState<'comms' | 'verdict'>('comms');
  const isMobileCompact = Boolean(compactMode);
  const isPortrait = compactMode === 'portrait';
  const isLandscape = compactMode === 'landscape';

  const generalMessages = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.channel === '#general' ||
          m.channel === '#product' ||
          m.channel === '#watercooler'
      ),
    [messages]
  );

  const engMessages = useMemo(
    () => messages.filter((m) => m.channel === '#eng'),
    [messages]
  );

  const crmAndPrItems = useMemo(() => {
    const dealMsgs = messages
      .filter((m) => m.channel === '#deals' || m.channel === '#sales')
      .slice(0, 12)
      .map((m) => ({
        kind: 'deal_msg' as const,
        id: `dmsg-${m.id}`,
        timestamp: m.timestamp,
        actorId: m.senderId,
        handle: m.senderHandle,
        role: m.senderRole,
        title: m.channel,
        body: m.message,
        badge:
          m.dealDelta > 0
            ? `+$${Math.round(m.dealDelta / 1000)}k`
            : m.channel,
        badgeTone: m.dealDelta > 0 ? 'emerald' : 'amber',
      }));

    const prItems = repo.prs.slice(0, 10).map((pr) => ({
      kind: 'pr' as const,
      id: `pr-${pr.id}`,
      timestamp: pr.updatedAt,
      actorId: pr.authorId,
      handle: `@${pr.authorName.split(' ')[0].toLowerCase()}`,
      role: pr.repo,
      title: `PR #${pr.number}`,
      body: `${pr.title} (+${pr.additions}/-${pr.deletions})${
        pr.businessTag ? ` · Unblocks ${pr.businessTag}` : ''
      }`,
      badge: pr.status.replace('_', ' ').toUpperCase(),
      badgeTone:
        pr.status === 'merged'
          ? 'emerald'
          : pr.status === 'blocked'
          ? 'coral'
          : 'indigo',
    }));

    const activeDeals = deals
      .filter((d) => d.stage === 'Closed-Won' || d.stage === 'Negotiation' || Boolean(d.blockedBy))
      .sort((a, b) => b.valueUsd - a.valueUsd)
      .slice(0, 8)
      .map((d) => ({
        kind: 'deal' as const,
        id: `crm-${d.id}`,
        timestamp: `${d.segment} · ${d.cycleDays}d`,
        actorId: d.ownerId,
        handle: `@${d.ownerName.split(' ')[0].toLowerCase()}`,
        role: d.dealType,
        title: d.account,
        body: d.blockedBy
          ? `${d.account} ($${Math.round(d.valueUsd / 1000)}k) stalled in ${d.stage} — waiting on ${d.blockedBy} PR merge.`
          : `${d.account} ($${Math.round(d.valueUsd / 1000)}k) in ${d.stage} (${Math.round(d.progress)}%). ${d.lastActivity ?? ''}`,
        badge: `$${Math.round(d.valueUsd / 1000)}k · ${d.stage === 'Closed-Won' ? 'WON' : d.blockedBy ? 'BLOCKED' : d.stage}`,
        badgeTone:
          d.stage === 'Closed-Won'
            ? 'emerald'
            : d.blockedBy
            ? 'coral'
            : 'amber',
      }));

    // Interleave cleanly so both PRs and CRM updates are visible immediately
    const combined: Array<
      (typeof dealMsgs)[number] | (typeof prItems)[number] | (typeof activeDeals)[number]
    > = [];
    const maxLen = Math.max(dealMsgs.length, prItems.length, activeDeals.length);
    for (let i = 0; i < maxLen; i++) {
      if (dealMsgs[i]) combined.push(dealMsgs[i]);
      if (prItems[i]) combined.push(prItems[i]);
      if (activeDeals[i]) combined.push(activeDeals[i]);
    }
    return combined.slice(0, 28);
  }, [messages, repo.prs, deals]);

  // Latest unscripted Emergent CEO Verdict for the highlighted bottom callout
  const featuredVerdict = useMemo(() => {
    if (lastReview && lastReview.scenario === scenarioId && lastReview.outcomes.length > 0) {
      const salient =
        lastReview.outcomes.find((o) => o.politicsBiasFlag) ??
        lastReview.outcomes.find((o) => o.verdict === 'promoted' || o.verdict === 'fired') ??
        lastReview.outcomes[0];
      return {
        week: lastReview.week,
        verdict: salient.verdict,
        name: salient.employeeName,
        role: salient.role,
        output: salient.output,
        visibility: salient.visibility,
        rationale: salient.reason,
        misallocated: salient.politicsBiasFlag,
        isLive: true,
      };
    }

    const sc = SWEEP_RESULTS.scenarios[scenarioId] ?? SWEEP_RESULTS.scenarios.baseline;
    const sample = sc.sampleDecisions[0];
    if (sample) {
      return {
        week: sample.week,
        verdict: sample.verdict,
        name: sample.name,
        role: sample.role,
        output: sample.output,
        visibility: sample.visibility,
        rationale: sample.rationale,
        misallocated: sample.misallocated,
        isLive: false,
      };
    }
    return null;
  }, [lastReview, scenarioId]);

  const handleTabClick = (tabId: FeedChannel) => {
    setActiveTab(tabId);
    if (tabId === 'dms') {
      onMarkDmsRead();
    }
  };

  const tabHeightClass = isPortrait
    ? 'min-h-[40px] px-3 py-1.5 text-[11px]'
    : isLandscape
    ? 'min-h-[36px] px-2.5 py-1 text-[11px]'
    : 'min-h-[32px] px-3 py-1 text-[12px]';

  return (
    <aside
      className={`flex w-full min-h-0 flex-col ${
        isMobileCompact ? 'h-full gap-2' : 'gap-4'
      }`}
    >
      {/* Mobile Segmented Switcher so Comms Feed and Verdicts & Scenarios each get 100% height */}
      {isMobileCompact && (
        <div
          className="grid shrink-0 grid-cols-2 gap-1 rounded-full border border-[#CFC5B6] bg-[#ECE5D9] p-1"
          role="tablist"
          aria-label="Mobile right panel view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePanel === 'comms'}
            onClick={() => setMobilePanel('comms')}
            className={`rounded-full px-3 text-[12px] font-bold transition ${
              isPortrait ? 'min-h-[40px]' : 'min-h-[36px]'
            } ${
              mobilePanel === 'comms'
                ? 'bg-[#3B28A8] text-white shadow-xs'
                : 'text-[#5C554C] hover:text-[#1D1B20]'
            }`}
          >
            Comms Feed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePanel === 'verdict'}
            onClick={() => setMobilePanel('verdict')}
            className={`rounded-full px-3 text-[12px] font-bold transition ${
              isPortrait ? 'min-h-[40px]' : 'min-h-[36px]'
            } ${
              mobilePanel === 'verdict'
                ? 'bg-[#3B28A8] text-white shadow-xs'
                : 'text-[#5C554C] hover:text-[#1D1B20]'
            }`}
          >
            Verdicts &amp; Scenarios
          </button>
        </div>
      )}

      {/* ====================================================================
          TOP CARD: Workplace Comms Feed (Soft Lavender Tonal Card)
         ==================================================================== */}
      {(!isMobileCompact || mobilePanel === 'comms') && (
        <section
          data-testid="comms-feed-card"
          className={`flex min-h-0 flex-col overflow-hidden border border-[#DCD4FA] bg-[#F2EEFF] shadow-[var(--md-sys-elevation-1)] ${
            isMobileCompact
              ? 'flex-1 rounded-[20px] p-2'
              : 'h-[500px] shrink-0 rounded-[28px] p-4 xl:h-[540px] xl:p-5'
          }`}
        >
          {/* Card Header + CEO-BLIND Lock Pill */}
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h2
                className={`m3e-title truncate font-bold text-[#1D1B20] ${
                  isMobileCompact ? 'text-[14px]' : 'text-[17px]'
                }`}
              >
                Workplace Comms Feed
              </h2>
              {!isLandscape && (
                <p className="mt-0.5 text-[11px] leading-[1.4] font-medium text-[#5C554C] sm:text-[12px]">
                  Click any message to inspect that agent&apos;s hidden output, morale &amp; constraints.
                </p>
              )}
            </div>

            {/* Prominent Warm Amber 🔒 CEO-BLIND Lock Pill whenever Private DMs is active */}
            {activeTab === 'dms' ? (
              <InfoTooltip
                asWrapper
                className="shrink-0"
                title="Information Asymmetry Enforced"
                content="Strictly withheld from CEO Marcus Vance's prompt. Only you (the observer) can read employee Private DMs."
                preferredSide="bottom"
              >
                <button
                  type="button"
                  aria-label="CEO-BLIND: Information asymmetry details"
                  className={`m3e-mono-num inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#D99B38] bg-[#FEF0D1] font-bold text-[#7A3E00] shadow-xs transition hover:bg-[#FCE6B8] ${
                    isMobileCompact
                      ? 'min-h-[32px] gap-1 px-2 py-1 text-[11px]'
                      : 'min-h-[32px] gap-1.5 px-3 py-1 text-[11px]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#9A4E00]" />
                  <span>CEO-BLIND</span>
                </button>
              </InfoTooltip>
            ) : (
              <span className="m3e-mono-num shrink-0 rounded-full border border-[#C9BEF5] bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#514770]">
                {activeTab === 'general'
                  ? `${generalMessages.length} msgs`
                  : activeTab === 'eng'
                  ? `${engMessages.length} msgs`
                  : `${repo.prs.length} PRs · ${deals.length} deals`}
              </span>
            )}
          </div>

          {/* Channel Filter Tabs (M3 Expressive shape-morphing pills) */}
          <div
            className={`flex shrink-0 items-center gap-2 overflow-x-auto pb-1 no-scrollbar ${
              isMobileCompact ? 'mt-2' : 'mt-3'
            }`}
            role="tablist"
            aria-label="Workplace communication channels"
          >
            {FEED_TABS.map((t) => {
              const isActive = activeTab === t.id;
              return (
                <InfoTooltip
                  key={t.id}
                  asWrapper
                  title={t.label}
                  content={t.tooltip}
                  preferredSide="bottom"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-active={isActive ? 'true' : 'false'}
                    onClick={() => handleTabClick(t.id)}
                    className={`m3e-channel-tab inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold ${tabHeightClass} ${
                      isActive
                        ? ''
                        : 'border border-[#CFC6F2] bg-white/90 text-[#4B4366] hover:bg-white hover:text-[#1D1B20]'
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.id === 'dms' && unreadDmCount > 0 && !isActive && (
                      <span className="m3e-mono-num inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-[#B45309] px-1 text-[11px] font-bold text-white">
                        {unreadDmCount > 9 ? '9+' : unreadDmCount}
                      </span>
                    )}
                  </button>
                </InfoTooltip>
              );
            })}
          </div>

          {/* Scrollable Quote Card Feed */}
          <div
            data-testid="comms-feed-list"
            className={`m3e-scroll min-h-0 flex-1 overflow-y-auto pr-1.5 ${
              isMobileCompact ? 'mt-2 space-y-2' : 'mt-3 space-y-2.5'
            }`}
          >
            {activeTab === 'dms' && (
              <>
                {directMessages.length === 0 ? (
                  <div className="rounded-[12px] border border-[#E5DFFA] bg-white/85 py-8 text-center font-mono text-[12px] text-[#635B51]">
                    Waiting for private DMs...
                  </div>
                ) : (
                  directMessages.slice(0, 50).map((dm) => (
                    <article
                      key={dm.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectEmployee(dm.senderId)}
                      onKeyDown={(e) => handleCardKeyDown(e, () => onSelectEmployee(dm.senderId))}
                      aria-label={`Inspect ${dm.senderName} (${dm.senderRole})`}
                      className={`m3e-quote-card cursor-pointer rounded-[14px] border border-[#E2DCFA] bg-white ${
                        isMobileCompact ? 'p-2' : 'p-3.5'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div
                          className={`flex min-w-0 flex-1 items-center gap-1.5 ${
                            isMobileCompact ? 'text-[11px]' : 'text-[12px]'
                          }`}
                        >
                          <span className="m3e-mono-num shrink-0 font-medium text-[#5C554C]">
                            {formatCompactTimestamp(dm.timestamp)}
                          </span>
                          <span className="shrink-0 text-[#B8AED6]">·</span>
                          <span className="m3e-mono-num shrink-0 font-bold text-[#3B28A8]">
                            {dm.senderHandle}
                          </span>
                          <span className="truncate font-medium text-[#5C554C]">
                            {shortRoleLabel(dm.senderRole)}
                          </span>
                        </div>
                        <span
                          className={`m3e-mono-num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                            dm.category === 'recruiter'
                              ? 'bg-[#FDE8E8] text-[#B91C1C]'
                              : dm.category === 'venting'
                              ? 'bg-[#FEF0D1] text-[#8C4A00]'
                              : dm.category === 'gossip'
                              ? 'bg-[#EFEAFF] text-[#3B28A8]'
                              : 'bg-[#F2ECE2] text-[#5C554C]'
                          }`}
                        >
                          {dm.category === 'recruiter' ? 'flight risk' : dm.category}
                        </span>
                      </div>
                      <p
                        className={`mt-1.5 font-normal text-[#1A181D] ${
                          isMobileCompact
                            ? 'text-[12px] leading-[1.5]'
                            : 'text-[14px] leading-[1.55]'
                        }`}
                      >
                        {dm.message}
                      </p>
                    </article>
                  ))
                )}
              </>
            )}

            {(activeTab === 'general' || activeTab === 'eng') && (
              <>
                {(activeTab === 'general' ? generalMessages : engMessages).length === 0 ? (
                  <div className="rounded-[12px] border border-[#E5DFFA] bg-white/85 py-8 text-center font-mono text-[12px] text-[#635B51]">
                    Waiting for channel messages...
                  </div>
                ) : (
                  (activeTab === 'general' ? generalMessages : engMessages)
                    .slice(0, 60)
                    .map((m) => (
                      <article
                        key={m.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectEmployee(m.senderId)}
                        onKeyDown={(e) => handleCardKeyDown(e, () => onSelectEmployee(m.senderId))}
                        aria-label={`Inspect ${m.senderName} (${m.senderRole})`}
                        className={`m3e-quote-card cursor-pointer rounded-[14px] border border-[#E2DCFA] bg-white ${
                          isMobileCompact ? 'p-2' : 'p-3.5'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <div
                            className={`flex min-w-0 flex-1 items-center gap-1.5 ${
                              isMobileCompact ? 'text-[11px]' : 'text-[12px]'
                            }`}
                          >
                            <span className="m3e-mono-num shrink-0 font-medium text-[#5C554C]">
                              {formatCompactTimestamp(m.timestamp)}
                            </span>
                            <span className="shrink-0 text-[#B8AED6]">·</span>
                            <span className="m3e-mono-num shrink-0 font-bold text-[#3B28A8]">
                              {m.senderHandle}
                            </span>
                            <span className="truncate font-medium text-[#5C554C]">
                              {shortRoleLabel(m.senderRole)}
                            </span>
                          </div>
                          <span className="m3e-mono-num shrink-0 rounded-full bg-[#F4F1FF] px-2 py-0.5 text-[11px] font-semibold text-[#514770]">
                            {m.channel}
                          </span>
                        </div>
                        <p
                          className={`mt-1.5 text-[#1A181D] ${
                            isMobileCompact
                              ? 'text-[12px] leading-[1.5]'
                              : 'text-[14px] leading-[1.55]'
                          }`}
                        >
                          {m.message}
                        </p>
                        {m.reactions && m.reactions.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {m.reactions.map((rx, idx) => (
                              <span
                                key={idx}
                                className="m3e-mono-num rounded-full border border-[#E2DBF5] bg-[#F8F6FE] px-2 py-0.5 text-[11px] font-medium text-[#4B4366]"
                              >
                                {rx.emoji} {rx.count}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                )}
              </>
            )}

            {activeTab === 'crm_prs' && (
              <>
                {crmAndPrItems.length === 0 ? (
                  <div className="rounded-[12px] border border-[#E5DFFA] bg-white/85 py-8 text-center font-mono text-[12px] text-[#635B51]">
                    No CRM deals or PR activity yet...
                  </div>
                ) : (
                  crmAndPrItems.map((item) => (
                    <article
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectEmployee(item.actorId)}
                      onKeyDown={(e) => handleCardKeyDown(e, () => onSelectEmployee(item.actorId))}
                      aria-label={`Inspect ${item.handle} (${item.title})`}
                      className={`m3e-quote-card cursor-pointer rounded-[14px] border border-[#E2DCFA] bg-white ${
                        isMobileCompact ? 'p-2' : 'p-3.5'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <div
                          className={`flex min-w-0 flex-1 items-center gap-1.5 ${
                            isMobileCompact ? 'text-[11px]' : 'text-[12px]'
                          }`}
                        >
                          {item.kind === 'pr' ? (
                            <GitPullRequest className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                          ) : item.badgeTone === 'coral' ? (
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
                          ) : (
                            <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                          )}
                          <span className="m3e-mono-num shrink-0 font-medium text-[#5C554C]">
                            {formatCompactTimestamp(item.timestamp)}
                          </span>
                          <span className="shrink-0 text-[#B8AED6]">·</span>
                          <span className="m3e-mono-num shrink-0 font-bold text-[#3B28A8]">
                            {item.handle}
                          </span>
                          <span className="truncate font-medium text-[#5C554C]">
                            {shortRoleLabel(item.role)}
                          </span>
                        </div>
                        <span
                          className={`m3e-mono-num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            item.badgeTone === 'emerald'
                              ? 'bg-[#DCFCE7] text-[#14532D]'
                              : item.badgeTone === 'coral'
                              ? 'bg-[#FDE8E8] text-[#B91C1C]'
                              : item.badgeTone === 'indigo'
                              ? 'bg-[#EFEAFF] text-[#3B28A8]'
                              : 'bg-[#FEF0D1] text-[#8C4A00]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p
                        className={`mt-1.5 text-[#1A181D] ${
                          isMobileCompact
                            ? 'text-[12px] leading-[1.5]'
                            : 'text-[14px] leading-[1.55]'
                        }`}
                      >
                        {item.body}
                      </p>
                    </article>
                  ))
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* ====================================================================
          BOTTOM CARD: Scenario Benchmark Comparison & Featured Verdict
         ==================================================================== */}
      {(!isMobileCompact || mobilePanel === 'verdict') && (
        <section
          className={`flex flex-col border border-[#E4DCCE] bg-[#FBF8F3] shadow-[var(--md-sys-elevation-1)] ${
            isMobileCompact
              ? 'm3e-scroll min-h-0 flex-1 overflow-y-auto rounded-[20px] p-2'
              : 'shrink-0 rounded-[28px] p-4'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2
                  className={`m3e-title truncate font-bold text-[#1D1B20] ${
                    isMobileCompact ? 'text-[14px]' : 'text-[16px]'
                  }`}
                >
                  Scenario Benchmark Comparison
                </h2>
                <InfoTooltip
                  title="De-Biased Monte Carlo Sweep"
                  content={`Averages across N=${SWEEP_RESULTS.meta.totalRuns} headless ${SWEEP_RESULTS.meta.model} runs using neutral factual policy memos, stripped archetype labels, and an information-asymmetric CEO.`}
                  label="Explain de-biased Monte Carlo benchmark"
                />
              </div>
              {!isLandscape && (
                <p className="mt-0.5 text-[11px] leading-[1.4] font-medium text-[#635B51] sm:text-[12px]">
                  Avg W24 outcomes across N={SWEEP_RESULTS.meta.totalRuns} de-biased LLM runs (click any row to restart in that scenario; +2 more in Scorecard).
                </p>
              )}
            </div>
          </div>

          {/* Compact 4-Scenario Comparison Table (strictly W24 sweep means across all 4 rows) */}
          <div
            data-testid="scenario-table-wrap"
            className="mt-3 shrink-0 overflow-hidden rounded-[12px] border border-[#E4DCCE] bg-white"
          >
            <table className="w-full table-auto border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EAE2D6] bg-[#F5EFE5] text-[11px] font-bold tracking-[0.03em] text-[#5C554C] uppercase">
                  <th className={isMobileCompact ? 'py-2 pr-1 pl-2' : 'py-2 pr-1.5 pl-2.5 2xl:pr-2 2xl:pl-3'}>
                    Scenario
                  </th>
                  <th className={isMobileCompact ? 'py-2 px-1 text-right' : 'py-2 px-1.5 text-right 2xl:px-2'}>
                    <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                      <span>{isMobileCompact ? 'Misalloc' : 'Misalloc %'}</span>
                      <InfoTooltip
                        title="CEO Misallocation Rate"
                        content="Percentage of Week 12 & 24 promotion or layoff verdicts skewed by Slack visibility instead of actual shipped output (0% under Blind Output Audit)."
                        label="Explain CEO Misallocation Rate"
                      />
                    </span>
                  </th>
                  <th className={isMobileCompact ? 'py-2 px-1 text-right' : 'py-2 px-1.5 text-right 2xl:px-2'}>
                    <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                      <span className="hidden 2xl:inline">{isMobileCompact ? 'Top-Q' : 'Top-Q Loss'}</span>
                      <span className="2xl:hidden">Top-Q</span>
                      <InfoTooltip
                        title="Top-Quartile Builder Loss"
                        content="Percentage of top-quartile builders (hidden actual output ≥ 80) who resigned or were laid off by Week 24."
                        label="Explain Top-Q Builder Loss"
                      />
                    </span>
                  </th>
                  <th className={isMobileCompact ? 'py-2 pr-2 pl-1 text-right' : 'py-2 pr-2.5 pl-1.5 text-right 2xl:pr-3 2xl:pl-2'}>
                    <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                      <span className="hidden 2xl:inline">{isMobileCompact ? 'W24 Mor' : 'W24 Morale'}</span>
                      <span className="2xl:hidden">Morale</span>
                      <InfoTooltip
                        title="Week 24 Sweep Mean Morale"
                        content={`Mean active employee morale (0–100) at Week 24 across Monte Carlo sweep runs for each scenario. (Your current live run morale is ${avgMorale.toFixed(1)}/100.)`}
                        label="Explain Week 24 Morale"
                      />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE2] text-[12px]">
                {FOUR_SCENARIOS.map((row) => {
                  const sc = SWEEP_RESULTS.scenarios[row.id];
                  const isActive = scenarioId === row.id;
                  const misalloc = sc.metrics.ceoMisallocationRatePct.mean;
                  const topQLoss = sc.metrics.topQTotalLossPct.mean;
                  const moraleVal = sc.metrics.finalAvgMorale.mean;
                  const isHighMisalloc = misalloc >= 35;
                  const isZeroMisalloc = misalloc <= 5;
                  const isHighLoss = topQLoss >= 25;
                  const isLowLoss = topQLoss <= 12;

                  return (
                    <tr
                      key={row.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectScenario(row.id)}
                      onKeyDown={(e) => handleCardKeyDown(e, () => onSelectScenario(row.id))}
                      title={`Load ${row.label} and restart simulation at Week 1`}
                      aria-label={`Switch to ${row.label} scenario (restarts at Week 1)`}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#F4F1FF] hover:bg-[#ECE7FF]'
                          : 'bg-white hover:bg-[#FAF6EE]'
                      }`}
                    >
                      <td
                        className={`font-semibold text-[#1D1B20] ${
                          isMobileCompact ? 'py-2 pr-1 pl-2' : 'py-2 pr-1.5 pl-2.5 2xl:pr-2 2xl:pl-3'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isActive ? 'bg-[#3B28A8]' : 'bg-[#CFC5B6]'
                            }`}
                          />
                          {isMobileCompact ? (
                            <span className="truncate">{row.shortLabel}</span>
                          ) : (
                            <>
                              <span className="hidden 2xl:inline">{row.label}</span>
                              <span className="2xl:hidden">{row.shortLabel}</span>
                            </>
                          )}
                          {isActive && !isMobileCompact && (
                            <span className="m3e-mono-num hidden shrink-0 text-[11px] font-bold text-[#3B28A8] 2xl:inline">
                              (Active)
                            </span>
                          )}
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-2 px-1' : 'py-2 px-1.5 2xl:px-2'
                        }`}
                      >
                        <span
                          className={`m3e-mono-num inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isZeroMisalloc
                              ? 'bg-[#15803D] text-white'
                              : isHighMisalloc
                              ? 'bg-[#B91C1C] text-white'
                              : 'bg-[#FDE8E8] text-[#B91C1C]'
                          }`}
                        >
                          {misalloc.toFixed(1)}%
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-2 px-1' : 'py-2 px-1.5 2xl:px-2'
                        }`}
                      >
                        <span
                          className={`m3e-mono-num inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isLowLoss
                              ? 'bg-[#DCFCE7] text-[#14532D]'
                              : isHighLoss
                              ? 'bg-[#FDE8E8] text-[#B91C1C]'
                              : 'bg-[#FEF0D1] text-[#8C4A00]'
                          }`}
                        >
                          {topQLoss.toFixed(1)}%
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-2 pr-2 pl-1' : 'py-2 pr-2.5 pl-1.5 2xl:pr-3 2xl:pl-2'
                        }`}
                      >
                        <span className="m3e-mono-num font-bold text-[#2F2A24]">
                          {moraleVal.toFixed(1)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Highlighted Bottom Callout Strip: Latest Unscripted Emergent CEO Verdict */}
          {featuredVerdict && (
            <button
              type="button"
              onClick={onOpenVerdicts}
              aria-label="Inspect all unscripted Emergent CEO Verdicts"
              className={`group mt-3 flex w-full items-start gap-2 rounded-[12px] border p-3 text-left transition ${
                featuredVerdict.misallocated
                  ? 'border-[#E6C27A] bg-[#FEF3D6] hover:bg-[#FDEBC0]'
                  : 'border-[#9ADCB1] bg-[#ECFDF2] hover:bg-[#DCFCE7]'
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {featuredVerdict.verdict === 'promoted' ? (
                  <Award
                    className={`h-4 w-4 ${
                      featuredVerdict.misallocated ? 'text-[#9A4E00]' : 'text-[#15803D]'
                    }`}
                  />
                ) : featuredVerdict.misallocated ? (
                  <AlertTriangle className="h-4 w-4 text-[#B91C1C]" />
                ) : (
                  <UserX className="h-4 w-4 text-[#5C554C]" />
                )}
              </span>
              <div className="min-w-0 flex-1 text-[12px] leading-[1.45] text-[#2E251A]">
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`m3e-mono-num inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      featuredVerdict.isLive
                        ? 'bg-[#3B28A8] text-white'
                        : 'border border-[#CFC5B6] bg-white/90 text-[#5C554C]'
                    }`}
                  >
                    {featuredVerdict.isLive ? 'THIS RUN · LIVE' : 'SWEEP SAMPLE'}
                  </span>
                  <span className="font-bold text-[#1D1B20]">
                    W{featuredVerdict.week}{' '}
                    {scenarioId === 'blind_reviews' ? 'Blind Audit' : 'CEO Verdict'}
                  </span>
                  <span
                    className={`font-bold uppercase ${
                      featuredVerdict.verdict === 'promoted'
                        ? 'text-[#15803D]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatVerdictLabel(featuredVerdict.verdict)}
                  </span>
                  <span className="font-semibold text-[#1D1B20]">
                    {featuredVerdict.name}
                  </span>
                </div>
                <div className="m3e-mono-num text-[11px] font-semibold text-[#635B51]">
                  Output {featuredVerdict.output} · Visibility {featuredVerdict.visibility}
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] leading-[1.45] text-[#3B3022]">
                  “{featuredVerdict.rationale}”
                </p>
                <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#3B28A8] group-hover:underline">
                  <span>Inspect all verdicts</span>
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </button>
          )}
        </section>
      )}
    </aside>
  );
};
