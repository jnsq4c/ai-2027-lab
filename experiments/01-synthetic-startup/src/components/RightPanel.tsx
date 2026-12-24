import React, { useState } from 'react';
import { CrmDeal, SimulationCost, SlackChannel, SlackMessage } from '../types';
import { Briefcase, Cpu, Hash, TrendingUp } from 'lucide-react';

interface RightPanelProps {
  week: number;
  arrUsd: number;
  runwayMonths: number;
  avgMorale: number;
  activeCount: number;
  totalCount: number;
  messages: SlackMessage[];
  deals: CrmDeal[];
  cost: SimulationCost;
  onSelectEmployee: (id: string) => void;
  /** Compact tabbed mode for mobile portrait & short mobile landscape viewports */
  compactMode?: boolean;
}

const CHANNELS: Array<'ALL' | SlackChannel> = [
  'ALL',
  '#general',
  '#eng',
  '#sales',
  '#watercooler',
];

const CHANNEL_BADGE: Record<SlackChannel, string> = {
  '#general': 'text-sky-400 bg-sky-500/10 border-sky-500/25',
  '#eng': 'text-violet-400 bg-violet-500/10 border-violet-500/25',
  '#sales': 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  '#watercooler': 'text-orange-400 bg-orange-500/10 border-orange-500/25',
};

const STAGE_BADGE: Record<CrmDeal['stage'], string> = {
  Prospecting: 'text-slate-300 bg-slate-800',
  Demo: 'text-sky-300 bg-sky-500/15',
  Negotiation: 'text-amber-300 bg-amber-500/15',
  'Closed Won': 'text-emerald-300 bg-emerald-500/20',
  Churned: 'text-rose-300 bg-rose-500/20',
};

export const RightPanel: React.FC<RightPanelProps> = ({
  week,
  arrUsd,
  runwayMonths,
  avgMorale,
  activeCount,
  totalCount,
  messages,
  deals,
  cost,
  onSelectEmployee,
  compactMode = false,
}) => {
  const [activeChannel, setActiveChannel] = useState<'ALL' | SlackChannel>('ALL');
  const [mobileTab, setMobileTab] = useState<'slack' | 'crm'>('slack');

  const filteredMessages =
    activeChannel === 'ALL'
      ? messages
      : messages.filter((m) => m.channel === activeChannel);

  const totalPipelineUsd = deals
    .filter((d) => d.stage !== 'Churned' && d.stage !== 'Closed Won')
    .reduce((sum, d) => sum + d.valueUsd, 0);

  const showSlack = !compactMode || mobileTab === 'slack';
  const showCrm = !compactMode || mobileTab === 'crm';

  return (
    <aside className="flex h-full w-full flex-col border-t border-slate-800/90 bg-[#0c0f17] md:border-t-0 md:border-l">
      {/* 1. Runway / ARR / Morale Bars */}
      <div
        className={`shrink-0 border-b border-slate-800/80 ${
          compactMode ? 'px-2 py-1.5' : 'px-3.5 py-2.5'
        }`}
      >
        <div className={`grid grid-cols-3 ${compactMode ? 'gap-1.5' : 'gap-2.5'}`}>
          <KpiBar
            label="ARR"
            value={`$${(arrUsd / 1_000_000).toFixed(2)}M`}
            percent={Math.min(100, (arrUsd / 7_500_000) * 100)}
            barColor="bg-emerald-400"
            sub="Target $7.0M"
            compact={compactMode}
          />
          <KpiBar
            label="RUNWAY"
            value={`${runwayMonths.toFixed(1)}mo`}
            percent={Math.min(100, (runwayMonths / 24) * 100)}
            barColor={runwayMonths > 12 ? 'bg-sky-400' : 'bg-amber-400'}
            sub="Series A Cash"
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
            sub={`${activeCount}/${totalCount} Active`}
            compact={compactMode}
          />
        </div>
      </div>

      {/* Mobile / Compact Tab Switcher (Live Slack vs CRM Pipeline) */}
      {compactMode && (
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-800/80 bg-[#090c13] px-2 py-1">
          <button
            onClick={() => setMobileTab('slack')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 text-[11px] font-semibold transition ${
              mobileTab === 'slack'
                ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hash className="h-3 w-3 text-sky-400" />
            <span>Live Slack</span>
          </button>
          <button
            onClick={() => setMobileTab('crm')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 text-[11px] font-semibold transition ${
              mobileTab === 'crm'
                ? 'bg-slate-800 text-white ring-1 ring-slate-700'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="h-3 w-3 text-emerald-400" />
            <span>CRM ${(totalPipelineUsd / 1_000_000).toFixed(1)}M</span>
          </button>
        </div>
      )}

      {/* 2. Live Slack Feed */}
      {showSlack && (
        <div className="flex min-h-0 flex-1 flex-col border-b border-slate-800/80">
          <div
            className={`flex items-center justify-between gap-1 border-b border-slate-800/70 ${
              compactMode ? 'px-2 py-1' : 'px-3 py-2'
            }`}
          >
            {!compactMode && (
              <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Hash className="h-3.5 w-3.5 text-sky-400" />
                <span>LIVE SLACK</span>
              </div>
            )}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                  {ch === 'ALL' ? 'all' : ch.replace('#', '')}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`flex-1 space-y-1.5 overflow-y-auto ${
              compactMode ? 'px-2 py-1.5' : 'px-3 py-2'
            }`}
          >
            {filteredMessages.length === 0 ? (
              <div className="py-6 text-center font-mono text-xs text-slate-500">
                Waiting for Slack messages...
              </div>
            ) : (
              filteredMessages.slice(0, 45).map((m) => (
                <div
                  key={m.id}
                  onClick={() => onSelectEmployee(m.senderId)}
                  className={`group cursor-pointer rounded-lg border border-slate-800/70 bg-[#101521]/90 transition hover:border-slate-700 hover:bg-[#141b2a] ${
                    compactMode ? 'px-2 py-1.5' : 'px-2.5 py-2'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[11.5px] font-semibold text-slate-100 lg:text-xs">
                        {m.senderName}
                      </span>
                      {!compactMode && (
                        <span className="truncate text-[10px] text-slate-500">
                          {m.senderRole}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={`rounded border px-1 py-0.2 font-mono text-[9px] ${
                          CHANNEL_BADGE[m.channel]
                        }`}
                      >
                        {m.channel}
                      </span>
                      <span className="font-mono text-[8.5px] text-slate-400">
                        {m.timestamp}
                      </span>
                    </div>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-300 lg:mt-1 lg:text-[11.5px]">
                    {m.message}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[9px] lg:mt-1.5 lg:text-[9.5px]">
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
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. CRM Deal Pipeline Ticker */}
      {showCrm && (
        <div
          className={`flex flex-col border-b border-slate-800/80 ${
            compactMode ? 'min-h-0 flex-1' : 'h-[215px] shrink-0'
          }`}
        >
          {!compactMode && (
            <div className="flex items-center justify-between border-b border-slate-800/70 px-3 py-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Briefcase className="h-3.5 w-3.5 text-emerald-400" />
                <span>CRM PIPELINE</span>
              </div>
              <div className="flex items-center gap-1 font-mono text-[10px] text-emerald-400">
                <TrendingUp className="h-3 w-3" />
                <span>${(totalPipelineUsd / 1_000_000).toFixed(2)}M OPEN</span>
              </div>
            </div>
          )}

          <div
            className={`flex-1 space-y-1 overflow-y-auto ${
              compactMode ? 'px-2 py-1.5' : 'px-3 py-1.5'
            }`}
          >
            {deals.map((deal) => (
              <div
                key={deal.id}
                onClick={() => onSelectEmployee(deal.ownerId)}
                className="cursor-pointer rounded-md border border-slate-800/60 bg-[#101521]/70 px-2.5 py-1.5 transition hover:border-slate-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-slate-200">
                    {deal.account}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10.5px] font-semibold text-slate-100">
                      ${Math.round(deal.valueUsd / 1000)}k
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-medium ${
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
                        deal.stage === 'Closed Won'
                          ? 'bg-emerald-400'
                          : deal.stage === 'Churned'
                          ? 'bg-rose-500'
                          : 'bg-sky-400'
                      }`}
                      style={{
                        width: `${Math.max(4, Math.min(100, deal.progress))}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono text-[9px] text-slate-500">
                    {deal.ownerName.split(' ')[0]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Mandatory HUD / Parameter Badge */}
      <div
        className={`shrink-0 bg-[#080a10] ${
          compactMode ? 'px-2 py-1' : 'px-3 py-2'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-1.5 rounded-lg border border-slate-800/90 bg-[#0e131e] font-mono ${
            compactMode
              ? 'px-2 py-1 text-[9.5px]'
              : 'px-2.5 py-1.5 text-[10.5px]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1 text-slate-300">
            <Cpu className="h-3 w-3 shrink-0 text-sky-400 lg:h-3.5 lg:w-3.5" />
            <span className="truncate font-semibold text-white">
              {cost.modelName}
            </span>
            {!compactMode && (
              <span
                className={`shrink-0 rounded px-1 py-0.2 text-[9px] uppercase ${
                  cost.mode === 'live'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {cost.mode === 'live' ? 'LIVE API' : 'DEMO REPLAY'}
              </span>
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
            <span className="text-emerald-400">
              ${cost.estimatedUsd.toFixed(4)}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};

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
      compact ? 'px-1.5 py-1' : 'p-2'
    }`}
  >
    <div className="flex items-baseline justify-between gap-1">
      <span
        className={`font-mono font-semibold tracking-wider text-slate-400 ${
          compact ? 'text-[8.5px]' : 'text-[9.5px]'
        }`}
      >
        {label}
      </span>
      <span
        className={`font-mono font-bold text-white ${
          compact ? 'text-[10.5px]' : 'text-xs'
        }`}
      >
        {value}
      </span>
    </div>
    <div
      className={`w-full overflow-hidden rounded-full bg-slate-800 ${
        compact ? 'mt-1 h-1' : 'mt-1.5 h-1.5'
      }`}
    >
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${percent}%` }}
      />
    </div>
    {!compact && (
      <div className="mt-1 font-mono text-[9px] text-slate-500">{sub}</div>
    )}
  </div>
);
