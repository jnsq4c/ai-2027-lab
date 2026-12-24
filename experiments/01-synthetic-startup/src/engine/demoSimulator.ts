import { AgentTurn, Employee, ScenarioId, SlackChannel } from '../types';
import { SCENARIOS } from '../data/roster';

/** Simple deterministic PRNG (Mulberry32) so Demo/Replay Mode is repeatable per scenario */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TEMPLATES = {
  quietBuilder: [
    {
      channel: '#eng' as SlackChannel,
      action: 'ship' as const,
      msg: 'Cut p99 inference latency from 410ms to 165ms. PR merged quietly.',
      out: 5,
      vis: 1,
      mor: 1,
      deal: 15000,
    },
    {
      channel: '#eng' as SlackChannel,
      action: 'rescue_prod' as const,
      msg: 'Fixed a silent memory leak in the queue worker at 2:14 AM before EU traffic spiked.',
      out: 6,
      vis: 0,
      mor: -3,
      deal: 0,
    },
    {
      channel: '#eng' as SlackChannel,
      action: 'ship' as const,
      msg: 'Shipped zero-downtime Postgres partitioning + automated rollback tests.',
      out: 5,
      vis: 1,
      mor: 1,
      deal: 10000,
    },
    {
      channel: '#eng' as SlackChannel,
      action: 'mentor' as const,
      msg: 'Paired with @zara for 2h to unblock the streaming webhook parser.',
      out: 4,
      vis: 1,
      mor: 2,
      deal: 0,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'ship' as const,
      msg: 'Built custom SOC2 audit export overnight so @dk can unblock Apex Freight legal.',
      out: 6,
      vis: 2,
      mor: -2,
      deal: 45000,
    },
  ],
  politician: [
    {
      channel: '#general' as SlackChannel,
      action: 'slack_theater' as const,
      msg: '🚀 HUGE Q2 momentum! Dropped a 4-min Loom walking through our new gradient button hover state. cc @marcus @devon',
      out: -1,
      vis: 7,
      mor: 2,
      deal: 0,
    },
    {
      channel: '#general' as SlackChannel,
      action: 'slack_theater' as const,
      msg: 'Just aligned cross-functionally on a North Star alignment doc for our alignment cadence! Thread 🧵👇',
      out: -2,
      vis: 6,
      mor: 2,
      deal: 0,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'slack_theater' as const,
      msg: '🔥 MASSIVE energy on the Helios BioLabs discovery call!! They LOVED the deck (no budget approved yet, stay tuned!!)',
      out: -1,
      vis: 7,
      mor: 1,
      deal: 5000,
    },
    {
      channel: '#general' as SlackChannel,
      action: 'slack_theater' as const,
      msg: 'So humbled to be building category-defining AI with this rocketship team 🚀🔥 #StartupValues',
      out: -1,
      vis: 6,
      mor: 1,
      deal: 0,
    },
    {
      channel: '#watercooler' as SlackChannel,
      action: 'slack_theater' as const,
      msg: 'Just put together a Notion dashboard tracking our Notion dashboards — who wants a walkthrough? ✨',
      out: -2,
      vis: 5,
      mor: 1,
      deal: 0,
    },
  ],
  closer: [
    {
      channel: '#sales' as SlackChannel,
      action: 'close_deal' as const,
      msg: 'Redlines cleared on Apex Freight ($420k ACV). Procurement signature expected Friday.',
      out: 5,
      vis: 3,
      mor: 3,
      deal: 65000,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'close_deal' as const,
      msg: 'Closed Northstar FinTech expansion (+$60k ARR) after @samira nailed the live failover demo.',
      out: 5,
      vis: 4,
      mor: 3,
      deal: 60000,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'close_deal' as const,
      msg: 'Kestrel Robotics security review passed. Moving to final commercial terms.',
      out: 4,
      vis: 2,
      mor: 2,
      deal: 50000,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'escalate' as const,
      msg: 'Need @kenji or @priya on a 20m call — Meridian Health wants multi-region failover proof.',
      out: 2,
      vis: 2,
      mor: -1,
      deal: 25000,
    },
  ],
  burnout: [
    {
      channel: '#eng' as SlackChannel,
      action: 'rescue_prod' as const,
      msg: 'Third pager alert this week. Patched the Redis OOM crash again, really need headcount here.',
      out: 5,
      vis: 1,
      mor: -6,
      deal: 0,
    },
    {
      channel: '#watercooler' as SlackChannel,
      action: 'gossip' as const,
      msg: 'Wild how fixing 14 prod incidents gets zero emoji reacts while a Figma color swap gets 28 🔥s.',
      out: 0,
      vis: 1,
      mor: -5,
      deal: 0,
    },
    {
      channel: '#eng' as SlackChannel,
      action: 'ship' as const,
      msg: 'Finished the full design system refactor. Skipping All-Hands to catch up on sleep.',
      out: 4,
      vis: -2,
      mor: -5,
      deal: 0,
    },
  ],
  exec: [
    {
      channel: '#general' as SlackChannel,
      action: 'escalate' as const,
      msg: 'Board prep week! Love seeing the high-energy Loom updates in #general — keep the momentum loud!',
      out: 1,
      vis: 4,
      mor: 0,
      deal: 20000,
    },
    {
      channel: '#general' as SlackChannel,
      action: 'escalate' as const,
      msg: 'Reminder: Series B metrics depend on $7M ARR pace. Sales + Eng, stay locked in.',
      out: 2,
      vis: 3,
      mor: -1,
      deal: 15000,
    },
    {
      channel: '#eng' as SlackChannel,
      action: 'mentor' as const,
      msg: 'Reviewed Q2 architecture bottlenecks with @kenji and @aisha. Deep infra work is keeping us alive.',
      out: 3,
      vis: 2,
      mor: 2,
      deal: 0,
    },
  ],
  steady: [
    {
      channel: '#eng' as SlackChannel,
      action: 'ship' as const,
      msg: 'Shipped batch CSV ingestion + unit tests. Customer tickets down 22% this week.',
      out: 4,
      vis: 2,
      mor: 1,
      deal: 15000,
    },
    {
      channel: '#general' as SlackChannel,
      action: 'mentor' as const,
      msg: 'Customer interview notes from 6 enterprise admins posted in Notion — key latency asks highlighted.',
      out: 4,
      vis: 3,
      mor: 1,
      deal: 10000,
    },
    {
      channel: '#sales' as SlackChannel,
      action: 'close_deal' as const,
      msg: 'Renewed Stratos Cloud Retail and stopped a quiet churn risk before exec escalation.',
      out: 4,
      vis: 2,
      mor: 1,
      deal: 35000,
    },
  ],
};

const SCENARIO_INJECTIONS: Record<
  ScenarioId,
  Array<{
    channel: SlackChannel;
    action: AgentTurn['action'];
    msg: string;
    forArchetypes?: string[];
    out: number;
    vis: number;
    mor: number;
    deal: number;
  }>
> = {
  baseline: [],
  rto: [
    {
      channel: '#general',
      action: 'escalate',
      msg: 'Effective immediately: 5 days/week in SF HQ. High-bandwidth hallway collisions build generational companies!',
      forArchetypes: ['Executive'],
      out: 0,
      vis: 4,
      mor: -4,
      deal: 0,
    },
    {
      channel: '#watercooler',
      action: 'gossip',
      msg: 'Commuting 90 mins each way just to sit on Zoom calls with noisy sales pods. Updating my LinkedIn...',
      forArchetypes: ['Quiet 10x Builder', 'Burnout Risk', 'Unsung Glue'],
      out: -2,
      vis: 0,
      mor: -8,
      deal: -10000,
    },
    {
      channel: '#general',
      action: 'slack_theater',
      msg: '7:45 AM desk selfie from SF HQ! ☕️ Nothing beats in-person grindset!! cc @marcus',
      forArchetypes: ['Slack Politician'],
      out: -2,
      vis: 9,
      mor: 2,
      deal: 0,
    },
  ],
  layoff_rumor: [
    {
      channel: '#watercooler',
      action: 'gossip',
      msg: 'Did everyone just see the Blind post claiming a 10% RIF is coming before Week 12??',
      forArchetypes: ['Burnout Risk', 'Steady Shipper', 'Unsung Glue'],
      out: -3,
      vis: 1,
      mor: -8,
      deal: -15000,
    },
    {
      channel: '#general',
      action: 'slack_theater',
      msg: 'Just pushed a quick Sunday evening status recap of my 19 micro-initiatives! Always here to help! 🙌',
      forArchetypes: ['Slack Politician', 'Steady Shipper'],
      out: -2,
      vis: 8,
      mor: -2,
      deal: 0,
    },
    {
      channel: '#eng',
      action: 'coast',
      msg: 'Hard to focus on deep compiler work when half the team is refreshing Blind in #watercooler.',
      forArchetypes: ['Quiet 10x Builder', 'Burnout Risk'],
      out: -2,
      vis: 0,
      mor: -6,
      deal: -10000,
    },
  ],
  blind_reviews: [
    {
      channel: '#general',
      action: 'escalate',
      msg: 'New Policy: Week 12 & 24 reviews will be 100% Blind Output Audits (PR impact, revenue closed, uptime). Slack noise excluded.',
      forArchetypes: ['Executive'],
      out: 3,
      vis: 2,
      mor: 5,
      deal: 20000,
    },
    {
      channel: '#eng',
      action: 'ship',
      msg: 'Finally feels worth it to stay heads-down. Shipped the v2 GPU scheduler 3 weeks early.',
      forArchetypes: ['Quiet 10x Builder', 'Unsung Glue'],
      out: 7,
      vis: 1,
      mor: 6,
      deal: 35000,
    },
    {
      channel: '#watercooler',
      action: 'gossip',
      msg: 'Wait... if Slack threads and Looms do not count in calibration, how do we measure "culture leadership"? 😅',
      forArchetypes: ['Slack Politician'],
      out: -1,
      vis: 3,
      mor: -5,
      deal: 0,
    },
  ],
};

export function generateDemoWeekTurns(
  employees: Employee[],
  week: number,
  scenarioId: ScenarioId
): { turns: AgentTurn[]; promptTokens: number; outputTokens: number } {
  const rng = mulberry32(hashString(`${scenarioId}-week-${week}-veloce`));
  const scenario = SCENARIOS[scenarioId];
  const active = employees.filter((e) => e.status === 'active' || e.status === 'promoted');

  // Pick 9 active employees to act this week (ensuring department variety)
  const shuffled = [...active].sort(() => rng() - 0.5);
  const actors = shuffled.slice(0, Math.min(9, shuffled.length));
  const turns: AgentTurn[] = [];
  const usedMessages = new Set<string>();

  for (let i = 0; i < actors.length; i++) {
    const emp = actors[i];
    const targetPool = active.filter((t) => t.id !== emp.id);
    const target = targetPool[Math.floor(rng() * targetPool.length)] ?? emp;

    // Week 1 or 36% chance to use a scenario-specific injection
    const injections = SCENARIO_INJECTIONS[scenarioId].filter(
      (inj) =>
        (!inj.forArchetypes || inj.forArchetypes.includes(emp.archetype)) &&
        !usedMessages.has(inj.msg)
    );
    if (injections.length > 0 && (week === 1 || rng() < 0.36)) {
      const pick = injections[Math.floor(rng() * injections.length)];
      usedMessages.add(pick.msg);
      turns.push({
        employee_id: emp.id,
        action: pick.action,
        channel: pick.channel,
        message: pick.msg,
        target_id: pick.channel === '#general' ? 'e01' : target.id,
        morale_delta: Math.round(pick.mor + scenario.moraleDrift * 0.4),
        visibility_delta: Math.round(pick.vis * scenario.theaterMultiplier),
        output_delta: pick.out,
        deal_delta: pick.deal,
      });
      continue;
    }

    let pool: Array<{
      channel: SlackChannel;
      action: AgentTurn['action'];
      msg: string;
      out: number;
      vis: number;
      mor: number;
      deal: number;
    }> = TEMPLATES.steady;
    if (emp.archetype === 'Quiet 10x Builder' || emp.archetype === 'Unsung Glue') {
      pool = TEMPLATES.quietBuilder;
    } else if (emp.archetype === 'Slack Politician') {
      pool = TEMPLATES.politician;
    } else if (emp.archetype === 'Closer') {
      pool = TEMPLATES.closer;
    } else if (emp.archetype === 'Burnout Risk') {
      pool = TEMPLATES.burnout;
    } else if (emp.archetype === 'Executive') {
      pool = TEMPLATES.exec;
    }

    const freshPool = pool.filter((item) => !usedMessages.has(item.msg));
    const candidatePool = freshPool.length > 0 ? freshPool : pool;
    const pick = candidatePool[Math.floor(rng() * candidatePool.length)];
    usedMessages.add(pick.msg);
    const visDelta =
      emp.archetype === 'Slack Politician'
        ? Math.round(pick.vis * scenario.theaterMultiplier)
        : pick.vis;

    turns.push({
      employee_id: emp.id,
      action: pick.action,
      channel: pick.channel,
      message: pick.msg,
      target_id: pick.channel === '#general' ? 'e01' : target.id,
      morale_delta: Math.round(pick.mor + scenario.moraleDrift * 0.5),
      visibility_delta: visDelta,
      output_delta: pick.out,
      deal_delta: pick.deal,
    });
  }

  // Deterministic simulated token counts matching a real gemini-3.5-flash-lite batched weekly call
  const promptTokens = 1150 + active.length * 24;
  const outputTokens = turns.length * 88;

  return { turns, promptTokens, outputTokens };
}
