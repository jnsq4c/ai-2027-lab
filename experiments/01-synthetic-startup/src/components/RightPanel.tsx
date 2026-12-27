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

const FEED_TABS: Array<{ id: FeedChannel; label: string }> = [
  { id: 'general', label: '#general' },
  { id: 'eng', label: '#eng' },
  { id: 'dms', label: 'Private DMs' },
  { id: 'crm_prs', label: 'CRM/PRs' },
];

const FOUR_SCENARIOS: Array<{ id: ScenarioId; label: string; shortLabel: string }> = [
  { id: 'baseline', label: 'Baseline', shortLabel: 'Baseline' },
  { id: 'rto', label: 'Sudden RTO', shortLabel: 'RTO' },
  { id: 'layoff_rumor', label: '10% Layoff Rumor', shortLabel: 'Layoff' },
  { id: 'blind_reviews', label: 'Blind Output-Only', shortLabel: 'Blind' },
];

function shortRoleSlug(role: string): string {
  return role
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, 2)
    .join('-');
}

function formatCompactTimestamp(ts: string): string {
  // Turn "W1 · MON 9:06 AM" into crisp "W1 · 9:06 AM" or keep as-is
  const parts = ts.split('·').map((p) => p.trim());
  if (parts.length === 2) {
    const timeOnly = parts[1].replace(/^(MON|TUE|WED|THU|FRI|SAT|SUN)\s+/i, '');
    return `${parts[0]} · ${timeOnly}`;
  }
  return ts;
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
  // Default to Private DMs so Frame 1 immediately mirrors startup-ui-m3e.png + CEO-BLIND badge
  const [activeTab, setActiveTab] = useState<FeedChannel>('dms');
  const [showBlindTooltip, setShowBlindTooltip] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'comms' | 'verdict'>('comms');
  const isMobileCompact = Boolean(compactMode);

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
    const combined: Array<(typeof dealMsgs)[number] | (typeof prItems)[number] | (typeof activeDeals)[number]> = [];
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

  return (
    <aside
      className={`flex h-full w-full min-h-0 flex-col ${
        isMobileCompact ? 'gap-1.5' : 'gap-3'
      }`}
    >
      {/* Mobile Segmented Switcher so Comms Feed and Verdict Table each get 100% height */}
      {isMobileCompact && (
        <div
          className="grid shrink-0 grid-cols-2 gap-1 rounded-full border border-[#E4DCCE] bg-[#ECE5D9] p-0.5"
          role="tablist"
          aria-label="Mobile right panel view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePanel === 'comms'}
            onClick={() => setMobilePanel('comms')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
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
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              mobilePanel === 'verdict'
                ? 'bg-[#3B28A8] text-white shadow-xs'
                : 'text-[#5C554C] hover:text-[#1D1B20]'
            }`}
          >
            Verdicts &amp; Diff
          </button>
        </div>
      )}

      {/* ====================================================================
          TOP CARD: Workplace Communications Feed (Soft Lavender Tonal Card)
         ==================================================================== */}
      {(!isMobileCompact || mobilePanel === 'comms') && (
        <section
          className={`flex min-h-0 flex-1 flex-col overflow-hidden border border-[#DCD4FA] bg-[#F2EEFF] shadow-[var(--md-sys-elevation-1)] ${
            isMobileCompact ? 'rounded-[20px] p-2.5' : 'rounded-[28px] p-3.5'
          }`}
        >
          {/* Card Header + CEO-BLIND Lock Pill */}
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0">
              {!isMobileCompact && (
                <div className="m3e-eyebrow text-[10px] font-bold text-[#5D5478]">
                  WORKPLACE CHANNELS &amp; COMMS
                </div>
              )}
              <h2
                className={`m3e-title truncate font-bold text-[#1D1B20] ${
                  isMobileCompact ? 'text-[13px]' : 'mt-0.5 text-[16.5px]'
                }`}
              >
                Workplace Communications Feed
              </h2>
            </div>

            {/* Prominent Warm Amber 🔒 CEO-BLIND Lock Pill whenever Private DMs is active */}
            {activeTab === 'dms' ? (
              <div
                className="relative shrink-0"
                onMouseEnter={() => setShowBlindTooltip(true)}
                onMouseLeave={() => setShowBlindTooltip(false)}
              >
                <button
                  type="button"
                  onClick={() => setShowBlindTooltip((v) => !v)}
                  title="Strictly withheld from CEO Marcus Vance's prompt"
                  className={`m3e-mono-num inline-flex items-center gap-1 rounded-full border border-[#F0CE86] bg-[#FEF0D1] font-bold text-[#8C4A00] shadow-xs transition hover:bg-[#FCE6B8] ${
                    isMobileCompact
                      ? 'px-2 py-0.5 text-[9.5px]'
                      : 'gap-1.5 px-2.5 py-1 text-[10.5px]'
                  }`}
                >
                  <Lock className="h-3 w-3 shrink-0 text-[#B45309]" />
                  <span>CEO-BLIND</span>
                </button>
                {showBlindTooltip && (
                  <div
                    role="tooltip"
                    className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-2xl border border-[#F0CE86] bg-[#FFFDF8] p-2.5 text-[11px] font-medium leading-snug text-[#4A2D00] shadow-lg"
                  >
                    <div className="flex items-center gap-1 font-bold text-[#8C4A00]">
                      <Lock className="h-3 w-3" />
                      <span>Information Asymmetry Enforced</span>
                    </div>
                    <p className="mt-1 text-[#5C4930]">
                      Strictly withheld from CEO Marcus Vance&apos;s prompt. Only you (the observer) can read employee Private DMs.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <span className="m3e-mono-num shrink-0 rounded-full border border-[#DCD4FA] bg-white/80 px-2 py-0.5 text-[9.5px] font-semibold text-[#5D5478]">
                {activeTab === 'general'
                  ? `${generalMessages.length} msgs`
                  : activeTab === 'eng'
                  ? `${engMessages.length} eng`
                  : `${repo.prs.length} PRs · ${deals.length} deals`}
              </span>
            )}
          </div>

          {/* Channel Filter Tabs (M3 Expressive shape-morphing pills) */}
          <div
            className={`flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar ${
              isMobileCompact ? 'mt-1.5' : 'mt-2.5'
            }`}
            role="tablist"
            aria-label="Workplace communication channels"
          >
            {FEED_TABS.map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-active={isActive ? 'true' : 'false'}
                  onClick={() => handleTabClick(t.id)}
                  className={`m3e-channel-tab inline-flex shrink-0 items-center gap-1.5 font-semibold ${
                    isMobileCompact
                      ? 'px-2.5 py-0.5 text-[10.5px]'
                      : 'px-3 py-1 text-[11.5px]'
                  } ${
                    isActive
                      ? ''
                      : 'border border-[#E1DAFB] bg-white/85 text-[#4B4366] hover:bg-white hover:text-[#1D1B20]'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'dms' && unreadDmCount > 0 && !isActive && (
                    <span className="m3e-mono-num inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D97706] px-1 text-[9px] font-bold text-white">
                      {unreadDmCount > 9 ? '9+' : unreadDmCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Scrollable Quote Card Feed */}
          <div
            className={`m3e-scroll min-h-0 flex-1 overflow-y-auto pr-1 ${
              isMobileCompact ? 'mt-1.5 space-y-1.5' : 'mt-2.5 space-y-2'
            }`}
          >
            {activeTab === 'dms' && (
              <>
                {directMessages.length === 0 ? (
                  <div className="rounded-2xl border border-[#E5DFFA] bg-white/80 py-8 text-center font-mono text-xs text-[#7C7469]">
                    Waiting for private DMs...
                  </div>
                ) : (
                  directMessages.slice(0, 50).map((dm) => (
                    <article
                      key={dm.id}
                      onClick={() => onSelectEmployee(dm.senderId)}
                      className={`m3e-quote-card cursor-pointer rounded-2xl border border-[#E6E0FA] bg-white ${
                        isMobileCompact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] sm:text-[11px]">
                          <span className="m3e-mono-num shrink-0 font-medium text-[#7C7469]">
                            {formatCompactTimestamp(dm.timestamp)}
                          </span>
                          <span className="text-[#C5BCDF]">·</span>
                          <span className="m3e-mono-num truncate font-semibold text-[#3B28A8]">
                            {dm.senderHandle}-{shortRoleSlug(dm.senderRole)}
                          </span>
                        </div>
                        <span
                          className={`m3e-mono-num shrink-0 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase sm:text-[9px] ${
                            dm.category === 'recruiter'
                              ? 'bg-[#FDE8E8] text-[#DC2626]'
                              : dm.category === 'venting'
                              ? 'bg-[#FEF0D1] text-[#A15600]'
                              : dm.category === 'gossip'
                              ? 'bg-[#EFEAFF] text-[#3B28A8]'
                              : 'bg-[#F2ECE2] text-[#5C554C]'
                          }`}
                        >
                          {dm.category === 'recruiter' ? 'flight risk' : dm.category}
                        </span>
                      </div>
                      <p
                        className={`mt-1 leading-[1.4] font-normal text-[#1D1B20] ${
                          isMobileCompact ? 'text-[11.5px]' : 'text-[12.5px]'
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
                  <div className="rounded-2xl border border-[#E5DFFA] bg-white/80 py-8 text-center font-mono text-xs text-[#7C7469]">
                    Waiting for channel messages...
                  </div>
                ) : (
                  (activeTab === 'general' ? generalMessages : engMessages)
                    .slice(0, 60)
                    .map((m) => (
                      <article
                        key={m.id}
                        onClick={() => onSelectEmployee(m.senderId)}
                        className={`m3e-quote-card cursor-pointer rounded-2xl border border-[#E6E0FA] bg-white ${
                          isMobileCompact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] sm:text-[11px]">
                            <span className="m3e-mono-num shrink-0 font-medium text-[#7C7469]">
                              {formatCompactTimestamp(m.timestamp)}
                            </span>
                            <span className="text-[#C5BCDF]">·</span>
                            <span className="m3e-mono-num truncate font-semibold text-[#3B28A8]">
                              {m.senderHandle}-{shortRoleSlug(m.senderRole)}
                            </span>
                          </div>
                          <span className="m3e-mono-num shrink-0 rounded-full bg-[#F4F1FF] px-2 py-0.5 text-[9px] font-semibold text-[#5D5478]">
                            {m.channel}
                          </span>
                        </div>
                        <p
                          className={`mt-1 leading-[1.4] text-[#1D1B20] ${
                            isMobileCompact ? 'text-[11.5px]' : 'text-[12.5px]'
                          }`}
                        >
                          {m.message}
                        </p>
                        {m.reactions && m.reactions.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {m.reactions.map((rx, idx) => (
                              <span
                                key={idx}
                                className="m3e-mono-num rounded-full border border-[#EAE4F7] bg-[#F8F6FE] px-2 py-0.5 text-[10px] font-medium text-[#4B4366]"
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
                {crmAndPrItems.map((item) => (
                  <article
                    key={item.id}
                    onClick={() => onSelectEmployee(item.actorId)}
                    className={`m3e-quote-card cursor-pointer rounded-2xl border border-[#E6E0FA] bg-white ${
                      isMobileCompact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] sm:text-[11px]">
                        {item.kind === 'pr' ? (
                          <GitPullRequest className="h-3.5 w-3.5 shrink-0 text-[#3B28A8]" />
                        ) : item.badgeTone === 'coral' ? (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                        ) : (
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        )}
                        <span className="m3e-mono-num shrink-0 font-medium text-[#7C7469]">
                          {formatCompactTimestamp(item.timestamp)}
                        </span>
                        <span className="text-[#C5BCDF]">·</span>
                        <span className="m3e-mono-num truncate font-semibold text-[#3B28A8]">
                          {item.handle}-{shortRoleSlug(item.role)}
                        </span>
                      </div>
                      <span
                        className={`m3e-mono-num shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                          item.badgeTone === 'emerald'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : item.badgeTone === 'coral'
                            ? 'bg-[#FDE8E8] text-[#DC2626]'
                            : item.badgeTone === 'indigo'
                            ? 'bg-[#EFEAFF] text-[#3B28A8]'
                            : 'bg-[#FEF0D1] text-[#A15600]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <p
                      className={`mt-1 leading-[1.4] text-[#1D1B20] ${
                        isMobileCompact ? 'text-[11.5px]' : 'text-[12px]'
                      }`}
                    >
                      {item.body}
                    </p>
                  </article>
                ))}
              </>
            )}
          </div>
        </section>
      )}

      {/* ====================================================================
          BOTTOM CARD: Emergent CEO Verdict & 4-Scenario Diff (Warm Cream Card)
         ==================================================================== */}
      {(!isMobileCompact || mobilePanel === 'verdict') && (
        <section
          className={`flex flex-col border border-[#E6DEC9] bg-[#FBF8F3] shadow-[var(--md-sys-elevation-1)] ${
            isMobileCompact
              ? 'm3e-scroll min-h-0 flex-1 overflow-y-auto rounded-[20px] p-2.5'
              : 'shrink-0 rounded-[28px] p-3.5'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {!isMobileCompact && (
                <div className="m3e-eyebrow text-[10px] font-bold text-[#6E655A]">
                  EMERGENT CEO VERDICT &amp; 4-SCENARIO DIFF
                </div>
              )}
              <h2
                className={`m3e-title truncate font-bold text-[#1D1B20] ${
                  isMobileCompact ? 'text-[13px]' : 'mt-0.5 text-[16px]'
                }`}
              >
                Emergent CEO Verdict &amp; Scenario Delta
              </h2>
              {compactMode !== 'landscape' && (
                <p className="text-[10.5px] font-medium text-[#7A7165] sm:text-[11px]">
                  De-biased Monte Carlo sweep comparison (N={SWEEP_RESULTS.meta.totalRuns} runs · {SWEEP_RESULTS.meta.model})
                </p>
              )}
            </div>
          </div>

          {/* Compact 4-Scenario Comparison Table */}
          <div className="mt-1.5 shrink-0 overflow-hidden rounded-[14px] border border-[#E8E0D2] bg-white sm:mt-2.5 sm:rounded-[18px]">
            <table className="w-full table-auto border-collapse text-left">
              <thead>
                <tr
                  className={`border-b border-[#EFE8DC] bg-[#F5EFE5] font-bold tracking-[0.04em] text-[#6B6257] uppercase ${
                    isMobileCompact ? 'text-[9px]' : 'text-[10px]'
                  }`}
                >
                  <th className={isMobileCompact ? 'py-1 pr-1 pl-2' : 'py-1.5 pr-2 pl-3'}>
                    Scenario
                  </th>
                  <th className={isMobileCompact ? 'py-1 px-1 text-right' : 'py-1.5 px-2 text-right'}>
                    {isMobileCompact ? 'Misalloc' : 'Misalloc %'}
                  </th>
                  <th className={isMobileCompact ? 'py-1 px-1 text-right' : 'py-1.5 px-2 text-right'}>
                    {isMobileCompact ? 'Top-Q' : 'Top-Q Loss'}
                  </th>
                  <th className={isMobileCompact ? 'py-1 pr-2 pl-1 text-right' : 'py-1.5 pr-3 pl-2 text-right'}>
                    Morale
                  </th>
                </tr>
              </thead>
              <tbody
                className={`divide-y divide-[#F2ECE2] ${
                  isMobileCompact ? 'text-[10px]' : 'text-[11.5px]'
                }`}
              >
                {FOUR_SCENARIOS.map((row) => {
                  const sc = SWEEP_RESULTS.scenarios[row.id];
                  const isActive = scenarioId === row.id;
                  const misalloc = sc.metrics.ceoMisallocationRatePct.mean;
                  const topQLoss = sc.metrics.topQTotalLossPct.mean;
                  const moraleVal = isActive ? avgMorale : sc.metrics.finalAvgMorale.mean;
                  const isHighMisalloc = misalloc >= 35;
                  const isZeroMisalloc = misalloc <= 5;
                  const isHighLoss = topQLoss >= 25;
                  const isLowLoss = topQLoss <= 12;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => onSelectScenario(row.id)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#F4F1FF] hover:bg-[#ECE7FF]'
                          : 'bg-white hover:bg-[#FAF6EE]'
                      }`}
                    >
                      <td
                        className={`font-semibold text-[#1D1B20] ${
                          isMobileCompact ? 'py-1 pr-1 pl-2' : 'py-1.5 pr-2 pl-3'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isActive ? 'bg-[#3B28A8]' : 'bg-[#D6CCBD]'
                            }`}
                          />
                          <span className="truncate">
                            {isMobileCompact ? row.shortLabel : row.label}
                          </span>
                          {isActive && !isMobileCompact && (
                            <span className="m3e-mono-num text-[9.5px] font-bold text-[#3B28A8]">
                              (Active)
                            </span>
                          )}
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-1 px-1' : 'py-1.5 px-2'
                        }`}
                      >
                        <span
                          className={`m3e-mono-num inline-flex items-center justify-center rounded-full font-bold ${
                            isMobileCompact
                              ? 'px-1.5 py-0.2 text-[9.5px]'
                              : 'px-2 py-0.5 text-[10.5px]'
                          } ${
                            isZeroMisalloc
                              ? 'bg-[#15803D] text-white'
                              : isHighMisalloc
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-[#FDE8E8] text-[#B91C1C]'
                          }`}
                        >
                          {misalloc.toFixed(1)}%
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-1 px-1' : 'py-1.5 px-2'
                        }`}
                      >
                        <span
                          className={`m3e-mono-num inline-flex items-center justify-center rounded-full font-bold ${
                            isMobileCompact
                              ? 'px-1.5 py-0.2 text-[9.5px]'
                              : 'px-2 py-0.5 text-[10.5px]'
                          } ${
                            isLowLoss
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : isHighLoss
                              ? 'bg-[#FDE8E8] text-[#DC2626]'
                              : 'bg-[#FEF0D1] text-[#A15600]'
                          }`}
                        >
                          {topQLoss.toFixed(1)}%
                        </span>
                      </td>

                      <td
                        className={`text-right ${
                          isMobileCompact ? 'py-1 pr-2 pl-1' : 'py-1.5 pr-3 pl-2'
                        }`}
                      >
                        <span className="m3e-mono-num font-bold text-[#3D3832]">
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
              title="Click to inspect all unscripted Emergent CEO Verdicts"
              className={`group mt-2 flex w-full items-start gap-2 rounded-2xl border px-3 py-2 text-left transition sm:mt-2.5 ${
                featuredVerdict.misallocated
                  ? 'border-[#F2D59B] bg-[#FEF3D6] hover:bg-[#FDEBC0]'
                  : 'border-[#B2EAC4] bg-[#ECFDF2] hover:bg-[#DCFCE7]'
              }`}
            >
              <span className="mt-0.5 shrink-0">
                {featuredVerdict.verdict === 'promoted' ? (
                  <Award
                    className={`h-3.5 w-3.5 ${
                      featuredVerdict.misallocated ? 'text-[#B45309]' : 'text-[#15803D]'
                    }`}
                  />
                ) : featuredVerdict.misallocated ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
                ) : (
                  <UserX className="h-3.5 w-3.5 text-[#5C554C]" />
                )}
              </span>
              <div className="min-w-0 flex-1 text-[11px] leading-snug text-[#2E251A] sm:text-[11.5px]">
                <span className="font-bold text-[#1D1B20]">
                  W{featuredVerdict.week}{' '}
                  {scenarioId === 'blind_reviews' ? 'Blind Audit' : 'CEO Verdict'}:
                </span>{' '}
                <span
                  className={`font-bold uppercase ${
                    featuredVerdict.verdict === 'promoted'
                      ? 'text-[#15803D]'
                      : 'text-[#DC2626]'
                  }`}
                >
                  {featuredVerdict.verdict}
                </span>{' '}
                <span className="font-semibold text-[#1D1B20]">
                  {featuredVerdict.name}
                </span>{' '}
                <span className="m3e-mono-num text-[10px] text-[#6B5B45] sm:text-[10.5px]">
                  (Out {featuredVerdict.output}, Vis {featuredVerdict.visibility})
                </span>
                <span className="text-[#4A3D2C]">
                  {' '}— “{featuredVerdict.rationale}”
                </span>
              </div>
              <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-[#8C6D3F] transition-transform group-hover:translate-x-0.5" />
            </button>
          )}
        </section>
      )}
    </aside>
  );
};
