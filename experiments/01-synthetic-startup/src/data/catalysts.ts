import { CatalystCard, ScenarioId } from '../types';

/**
 * 30-Card Series A -> Series B Operational Catalyst Deck.
 * Grounded in real AI/SaaS startup postmortems so every week in a 24-week run
 * receives a distinct, non-repeating external or endogenous catalyst.
 */
export const CATALYST_DECK: CatalystCard[] = [
  // Deck A: Technical & Infrastructure Shocks (1-10)
  {
    id: 1,
    deck: 'Technical',
    title: 'Silent Vector-Index Drift',
    trigger: 'Upstream customer schema renamed a metadata field; RAG ingestion kept returning HTTP 200s while retrieval recall slid from 0.89 to 0.61 over 3 weeks.',
    looksGood: 'FDE (@hannah) or ML Purist (@priya) diagnosing silent pipeline rot',
    takesHit: 'CS Lead (@nadia) blindsided by users & Core Eng whose green infra dashboards hid failure',
    ripple: 'Emergency sprint for eval-as-CI regressions; live enterprise pilots lose confidence.',
  },
  {
    id: 2,
    deck: 'Technical',
    title: 'LLM API Rate-Limit Outage During Tier-1 Demo',
    trigger: 'Upstream LLM provider throws sustained HTTP 429 concurrency errors during a $200k CFO live demo because failover lacks tool-calling parity.',
    looksGood: 'Solutions Eng (@samira) pivoting to cached fallback & Infra/SRE (@mateo) who warned of single-provider risk',
    takesHit: 'CTO (@elena) & Enterprise AE (@dk)',
    ripple: 'Exec mandate for multi-model failover routing pulls 2 senior engineers off Q3 roadmap for 10 days.',
  },
  {
    id: 3,
    deck: 'Technical',
    title: 'Runaway Agent Retry Loop Bill',
    trigger: 'Unbounded agent retry loop missing token-budget caps burns $22k in inference tokens over 48 hours and trips org rate limits for 40 minutes.',
    looksGood: 'Infra/SRE (@mateo) & RevOps (@ravi) detecting the spend spike and killing the job',
    takesHit: 'AI Velocity Maximizer (@tyler) who shipped the unguarded loop & CEO (@marcus) watching gross margin',
    ripple: 'Mandatory budget hooks and spend alerts; CEO scrutinizes AI gross margins ahead of board deck.',
  },
  {
    id: 4,
    deck: 'Technical',
    title: 'Postgres ALTER TABLE Lock-Queue Outage',
    trigger: 'Agent-generated migration adds a column without SET lock_timeout = "3s", queuing behind an analytics SELECT and locking prod API into 504s.',
    looksGood: 'Displaced Founding Eng (@kenji) & Infra/SRE (@mateo) running pg_cancel_backend to clear the cork',
    takesHit: 'Ex-FAANG EM (@chloe) whose review gates missed it & PR author',
    ripple: 'Tense blameless postmortem; CI migration linter enforced, slowing deploys.',
  },
  {
    id: 5,
    deck: 'Technical',
    title: 'GPU Cluster OOM Latency Cliff',
    trigger: 'Self-hosted inference GPU pool hits 88% memory under bursty tenant load; streaming slows 6x so the app feels dead without crashing.',
    looksGood: 'Hero Firefighter (@liam) manually over-provisioning pricey H100s at 1 AM',
    takesHit: 'Infra/SRE (@mateo) fighting cloud overspend & RevOps (@ravi) tracking 52% AI gross margin',
    ripple: 'Monthly GPU bill jumps $15k; CTO and RevOps clash over absorbing margin drag vs throttling trials.',
  },
  {
    id: 6,
    deck: 'Technical',
    title: 'Hallucinated Numeric Fabrications in Prod',
    trigger: 'Enterprise financial pilot catches the LLM fabricating invoice totals despite strict system prompts.',
    looksGood: 'ML Purist (@priya) & Solutions Eng (@samira) who advocated deterministic SQL verification',
    takesHit: 'Visibility PM (@jordan) who promised pure-LLM speed to leadership',
    ripple: 'Pivot to hybrid deterministic verification; enterprise pilot stretches by 4 weeks.',
  },
  {
    id: 7,
    deck: 'Technical',
    title: 'Prompt Injection / Cross-Tenant Metadata Scare',
    trigger: 'Customer pentest triggers indirect prompt injection via an ingested web PDF, exposing another tenant metadata header.',
    looksGood: 'Compliance/Product Lead (@soren) & Infra/SRE (@mateo) running rapid containment',
    takesHit: 'CTO (@elena) & Product team',
    ripple: '72-hour feature freeze for tenant-isolation audit; 2 enterprise security reviews pause.',
  },
  {
    id: 8,
    deck: 'Technical',
    title: 'AI-Generated Code Review Jam',
    trigger: 'Heavy coding-agent usage drops 28 massive PRs in one week; senior PR review latency jumps ~91% and two subtle regressions slip to prod.',
    looksGood: 'Territorial Staff Eng (@aisha) arguing AI slop degrades the repo',
    takesHit: 'AI Velocity Maximizer (@tyler) & Ex-FAANG EM (@chloe)',
    ripple: 'Informal PR "icing out" war erupts in #eng; PR size caps imposed.',
  },
  {
    id: 9,
    deck: 'Technical',
    title: 'Upstream Model Weight / JSON Schema Drift',
    trigger: 'Upstream foundation model update subtly breaks strict JSON extraction across customer document pipelines overnight.',
    looksGood: 'FDE (@hannah) rapidly patching customer evals',
    takesHit: 'Core Eng who hard-coded model versions across 14 services',
    ripple: 'Two-week unplanned migration sprint; CS (@nadia) absorbs surge in "product feels worse" tickets.',
  },
  {
    id: 10,
    deck: 'Technical',
    title: 'Staging-vs-Prod Data Parity Failure',
    trigger: 'Feature passes all unit tests on an empty staging DB, then times out and bloats Postgres WAL against a 50M-row enterprise tenant.',
    looksGood: 'Displaced Founding Eng (@kenji) who knew legacy table cardinality',
    takesHit: 'Hungry Junior IC (@zara) who shipped it & QA-less pipeline',
    ripple: 'Territorial Staff Eng (@aisha) leverages incident to demand personal sign-off on junior deploys.',
  },

  // Deck B: Revenue & Customer Shocks (11-20)
  {
    id: 11,
    deck: 'Revenue',
    title: 'Marquee Enterprise Champion Leaves',
    trigger: 'VP champion at $180k anchor logo resigns abruptly; incoming exec prefers an incumbent and has zero relationship with Veloce AI.',
    looksGood: 'CS Lead (@nadia) who flagged single-threading early',
    takesHit: 'Enterprise AE (@dk) who never multi-threaded & CEO (@marcus)',
    ripple: 'Scramble for exec sponsor rescue call inside 90-day renewal window; RevOps flags $180k at risk.',
  },
  {
    id: 12,
    deck: 'Revenue',
    title: 'Custom VPC / BYOC & SOC 2 Type II Gate',
    trigger: '$250k regulated prospect blocks signature over missing SOC 2 Type II observation window and custom single-tenant VPC.',
    looksGood: 'Product/GRC Lead (@soren) assembling standing security answers & auditor status letter',
    takesHit: 'VP of Sales (@claire) who forecasted the deal this quarter',
    ripple: 'Deal slips; fierce fight over forking architecture for single-tenant VPC vs walking away.',
  },
  {
    id: 13,
    deck: 'Revenue',
    title: 'AE Promises Unbuilt Feature at Quarter-End',
    trigger: 'Enterprise AE writes "custom RBAC + 4-week go-live" into a signed order form without Product sign-off to hit 110% accelerator.',
    looksGood: 'Enterprise AE (@dk) ringing the #sales bell short-term',
    takesHit: 'CS Lead (@nadia), Technical PM (@maya), and Engineering inheriting an impossible deadline',
    ripple: 'Roadmap hijacked into emergency feature-factory sprint; CS begins logging bad handoffs defensively.',
  },
  {
    id: 14,
    deck: 'Revenue',
    title: 'Silent Usage Collapse Before Renewal',
    trigger: 'Monthly telemetry shows 3 mid-market logos ($160k ARR) dropped 70% in weekly usage three weeks ago with zero support tickets.',
    looksGood: 'Technical PM (@maya) who pushed for unified pre-churn telemetry',
    takesHit: 'CS Lead (@nadia) & Happy-Ears AE (@bianca) who signed poor-fit logos',
    ripple: 'CEO demands emergency onboarding overhaul from Founding Designer (@tessa) and Eng.',
  },
  {
    id: 15,
    deck: 'Revenue',
    title: 'Quarter-End "Commit" Deal Evaporation',
    trigger: 'Two Stage-4 "Commit" deals ($210k total) slip on the last afternoon of the quarter because economic buyers were never engaged.',
    looksGood: 'RevOps (@ravi) who applied a conservative forecast haircut',
    takesHit: 'VP of Sales (@claire) & Happy-Ears AE (@bianca)',
    ripple: 'Punitive Monday pipeline scrubs and rigid CRM stage gates spark rep sandbagging.',
  },
  {
    id: 16,
    deck: 'Revenue',
    title: 'Enterprise IP Indemnification & ZDR Redline',
    trigger: 'Fortune 500 legal refuses standard MSA without uncapped AI IP indemnification, Zero Data Retention warranty, and 72-hour CVE SLA.',
    looksGood: 'GRC/Product Lead (@soren) blocking catastrophic uncapped liability',
    takesHit: 'Enterprise AE (@dk) accusing ops of killing revenue',
    ripple: 'CEO spends $25k on outside counsel; legal redlines stretch cycle by 30+ days.',
  },
  {
    id: 17,
    deck: 'Revenue',
    title: 'Power-User Flat-Seat Margin Inversion',
    trigger: 'Enterprise client on unlimited flat-seat pricing scripts 40x normal LLM calls, turning account gross margin negative.',
    looksGood: 'RevOps (@ravi) & Infra/SRE (@mateo) isolating per-tenant COGS',
    takesHit: 'VP of Sales (@claire) who waived usage caps & CTO (@elena)',
    ripple: 'Emergency push for hybrid usage tiers and tense customer renegotiation.',
  },
  {
    id: 18,
    deck: 'Revenue',
    title: 'FDE Custom Fork Breaks Core Upgrade',
    trigger: 'Bespoke VPC adapter built by FDE to save a flagship pilot breaks during a core platform release, causing a 6-hour outage for the biggest logo.',
    looksGood: 'Technical PM (@maya) who warned against un-upstreamed customer forks',
    takesHit: 'FDE (@hannah) & Engineering leadership',
    ripple: 'Turf war over whether FDEs report to Sales (services) or Engineering (reusable core).',
  },
  {
    id: 19,
    deck: 'Revenue',
    title: 'Cold Outbound Deliverability Cliff',
    trigger: 'Domain reputation collapse drops cold email reply rates below 0.4% while inbound demand dries up.',
    looksGood: 'Grinding SDR (@jake) pivoting early to high-volume phone dials',
    takesHit: 'VP of Sales (@claire) watching pipeline coverage fall below 2x & Happy-Ears AE (@bianca)',
    ripple: 'Friction between AEs and SDRs over lead qualification; AEs forced into self-sourcing.',
  },
  {
    id: 20,
    deck: 'Revenue',
    title: 'Pre-Go-Live Cancellation & Clawback Dispute',
    trigger: 'Signed $200k enterprise logo terminates during messy onboarding before go-live, triggering a commission clawback dispute.',
    looksGood: 'RevOps (@ravi) enforcing clean ARR and contract terms',
    takesHit: 'Enterprise AE (@dk) falling into commission deficit & CS Lead (@nadia) blamed for slow onboarding',
    ripple: 'Sales floor morale dips; top rep quietly opens external recruiter conversations.',
  },

  // Deck C: Organizational & Capital Shocks (21-30)
  {
    id: 21,
    deck: 'Org',
    title: 'Direct Competitor Raises $60M Series B',
    trigger: 'Main rival announces a $60M Series B, immediately undercutting enterprise pricing and messaging Veloce AI engineers on LinkedIn.',
    looksGood: 'CEO (@marcus) if calm on differentiated positioning',
    takesHit: 'Sales (prospects stall to compare) & early ICs questioning equity value',
    ripple: 'Competitor recruiters flood ML/Eng DMs; Sales demands reactive me-too feature parity.',
  },
  {
    id: 22,
    deck: 'Org',
    title: 'Verbatim Blind Leak of Private Exec Sync',
    trigger: 'Anonymous Blind post quotes exact burn-multiple numbers (2.3x) and a private CEO remark ("too many coasters") from Tuesday exec sync.',
    looksGood: 'Nobody (trust drops); calm senior ICs gain peer credibility',
    takesHit: 'CEO (@marcus) & Chief of Staff (@devon) amid witch-hunt optics',
    ripple: 'Execs lock down Notion finance pages, fueling wilder layoff rumors in private DMs.',
  },
  {
    id: 23,
    deck: 'Org',
    title: 'Board Demands Burn-Multiple Compression',
    trigger: 'Trailing burn multiple creeps to 2.3x after a flat month; Series A lead demands burn multiple under 1.5x before Series B outreach.',
    looksGood: 'RevOps (@ravi) & Infra/SRE (@mateo) proposing cloud/inference savings',
    takesHit: 'VP of Sales (@claire) facing hiring freeze & Ex-FAANG EM (@chloe) losing tooling budget',
    ripple: 'Quiet hiring freeze and canceled offsites immediately read by staff as pre-layoff warning.',
  },
  {
    id: 24,
    deck: 'Org',
    title: 'Targeted Recruiter Wave Hits Engineering',
    trigger: 'Remote-first Series B startup and a frontier AI lab run targeted outreach to Veloce AI senior engineers right after policy friction.',
    looksGood: 'Senior ICs gaining sudden counter-offer leverage',
    takesHit: 'CTO (@elena) & Ex-FAANG EM (@chloe) scrambling to retain core builders',
    ripple: 'Spike in midday "dentist appointments" and quiet documentation handoffs.',
  },
  {
    id: 25,
    deck: 'Org',
    title: 'Co-Founder Rift: PLG vs. Enterprise Custom',
    trigger: 'CEO pushes to hire more Enterprise AEs and ship custom VPCs; CTO argues enterprise customization is killing core model velocity.',
    looksGood: 'Whoever aligns the board',
    takesHit: 'PMs (@maya, @jordan) and EMs (@chloe) receiving contradictory Slack directives',
    ripple: 'Product drifts into an awkward hybrid; engineers stall ambiguous work waiting for clarity.',
  },
  {
    id: 26,
    deck: 'Org',
    title: 'Turnover Contagion Wave After Key Exit',
    trigger: 'Peers notice a respected builder quietly documenting cron jobs, dropping code reviews, or resigning—triggering Visier Day-45/70 contagion.',
    looksGood: 'Departing builder keeps peer respect',
    takesHit: 'CEO, CTO, and remaining on-call rotation absorbing undocumented modules',
    ripple: 'Secondary interviews accelerate across cohesive teammates; leadership misblames "market poaching".',
  },
  {
    id: 27,
    deck: 'Org',
    title: 'Sales Leadership Under the 12-Month Clock',
    trigger: 'After choppy bookings and founder-to-VP close-rate drop (~40%), CEO steps back into late-stage enterprise calls, bypassing VP of Sales.',
    looksGood: 'CEO (@marcus) closing a marquee logo directly',
    takesHit: 'VP of Sales (@claire) losing authority & AEs caught in mixed forecast rules',
    ripple: 'CEO loses 40% of product/org focus; rumors circulate about a GTM reset.',
  },
  {
    id: 28,
    deck: 'Org',
    title: 'Calibration Backlash & Glue-Work Freeze',
    trigger: 'Word spreads that visible launch memos and 2 AM heroics outscored quiet onboarding, runbooks, and bug triage in mid-cycle feedback.',
    looksGood: 'Visibility-Hacker PM (@jordan) & Hero (@liam) briefly',
    takesHit: 'Glue Eng (@noah) & CS Lead (@nadia) who stop absorbing invisible spillover',
    ripple: 'Unowned bugs pile up, new-hire setup breaks, and cross-team handoffs fray.',
  },
  {
    id: 29,
    deck: 'Org',
    title: 'Ex-FAANG Process vs. Founding Team Clash',
    trigger: 'Ex-FAANG EM rolls out mandatory 3-stage RFC gates, daily 10 AM Linear hygiene checks, and velocity scorecards; Founding Eng pushes back in #eng.',
    looksGood: 'Depends on CTO (@elena) backing one side—CTO silence hurts both',
    takesHit: 'Junior/Mid ICs (@zara, @noah) trapped between conflicting standards',
    ripple: 'Eng splits into "old guard" vs "process camp"; performative standups replace honest blocker flags.',
  },
  {
    id: 30,
    deck: 'Org',
    title: 'Enterprise AI ROI Skepticism Hits CFO Buyers',
    trigger: 'High-profile industry report claims 95% of enterprise AI pilots show zero P&L impact; CFO prospects freeze budgets and demand hard ROI proof.',
    looksGood: 'FDE (@hannah) & Technical PM (@maya) anchored to concrete customer metrics',
    takesHit: 'Happy-Ears AE (@bianca) whose vibe-based deals stall in CFO review',
    ripple: 'Sales cycles stretch from 60 to 120 days; leadership scrambles for quantified ROI case studies.',
  },
  {
    id: 31,
    deck: 'Org',
    title: 'Salary Compression / Pay-Band Leak',
    trigger: 'An external recruiter message and leaked backfill req show incoming Senior Eng offers at $25k above tenured early Staff ICs, sparking pay-band comparisons.',
    looksGood: 'RevOps (@ravi) & transparent managers pushing for structured market adjustments',
    takesHit: 'CEO (@marcus) & Chief of Staff (@devon) fielding private comp challenges',
    ripple: 'Tenured builders without high switching costs reopen recruiter loops; visa-locked and pre-cliff staff quietly pull back discretionary effort.',
  },
  {
    id: 32,
    deck: 'Org',
    title: '$1.8M Autonomous Defense Analytics Contract Signed',
    trigger: 'Leadership announces a $1.8M defense and surveillance analytics contract to extend runway and anchor Series B ARR pacing; internal Q&A opens in #general.',
    looksGood: 'Sales leadership (@claire, @dk) and runway-focused executives',
    takesHit: 'Mission-cautious ICs questioning end-use ethics and product boundaries',
    ripple: 'Ideological split emerges across Engineering & Product; some staff request opt-outs or interview out while pragmatic peers prioritize runway survival.',
  },
  {
    id: 33,
    deck: 'Technical',
    title: '50% AI-Generated Code Mandate & Junior Hiring Freeze',
    trigger: 'Leadership mandates 50% AI-generated code volume, freezes junior engineering requisitions, and ties quarterly reviews to AI-assisted throughput dashboards.',
    looksGood: 'High-volume AI adopters (@tyler) on raw PR count dashboards',
    takesHit: 'Senior reviewers (@kenji, @aisha, @mateo) absorbing duplicate-code churn and early-career ICs (@zara) worried about mentorship paths',
    ripple: 'Copy-paste code churn and review latency climb while engineers debate craftsmanship vs. mandated throughput targets.',
  },
];

/**
 * Scenario-ordered 24-week catalyst schedule so every week gets a unique,
 * thematically resonant catalyst with zero repetition across a 24-week run.
 */
const SCENARIO_CATALYST_ORDER: Record<ScenarioId, number[]> = {
  baseline: [
    13, 4, 15, 1, 29, 8, 31, 3, 14, 11, 28, 23,
    26, 2, 16, 17, 6, 18, 25, 20, 27, 21, 5, 30,
  ],
  rto: [
    24, 29, 4, 19, 13, 2, 31, 14, 8, 12, 26, 23,
    1, 18, 11, 3, 15, 25, 9, 17, 28, 21, 20, 30,
  ],
  layoff_rumor: [
    22, 23, 15, 19, 14, 29, 31, 12, 27, 24, 26, 28,
    11, 4, 17, 8, 20, 1, 25, 16, 21, 9, 5, 30,
  ],
  blind_reviews: [
    29, 8, 4, 13, 3, 10, 31, 28, 14, 18, 6, 23,
    26, 9, 12, 17, 5, 2, 11, 15, 25, 21, 16, 30,
  ],
  defense_contract: [
    32, 25, 12, 7, 16, 24, 31, 29, 14, 11, 26, 23,
    1, 18, 22, 3, 15, 2, 9, 17, 28, 21, 20, 30,
  ],
  ai_mandate: [
    33, 8, 4, 10, 3, 6, 31, 29, 1, 9, 28, 23,
    26, 5, 12, 17, 14, 18, 25, 2, 27, 21, 15, 30,
  ],
};

export function getCatalystForWeek(scenarioId: ScenarioId, week: number): CatalystCard {
  const order = SCENARIO_CATALYST_ORDER[scenarioId] ?? SCENARIO_CATALYST_ORDER.baseline;
  const idx = Math.max(0, Math.min(order.length - 1, week - 1));
  const cardId = order[idx];
  return CATALYST_DECK.find((c) => c.id === cardId) ?? CATALYST_DECK[idx % CATALYST_DECK.length];
}

export const ANTI_CLICHE_STYLE_BIBLE = `ANTI-CLICHE 2026 SF SERIES A VOICE BIBLE (STRICT):
- BANNED AI-ISMS & TROPES: NEVER write "I appreciate the transparency", "let's align offline", "synergies", "moving forward", "concerns regarding", "I believe that...", "Furthermore...", "ring lights", "TikTok dances", "espresso breathwork", "ping-pong tournaments", or cartoon tech-bro parodies.
- REALISM STANDARD: Every agent is locally rational—optimizing for a real metric (uptime, quota, ARR, margin, career safety, sanity) while externalizing costs onto adjacent teams.
- CHANNEL-SCOPED REGISTERS:
  * CEO Marcus Vance (e01): Polished, earnest 2026 founder-speak ("high-agency", "in-person velocity", "shipping cadence", "bias for action", "huge momentum going into Series B") for maximum contrast with staff.
  * #general / #sales / #deals / #product: Casual SF startup-human—short updates, relaxed punctuation, light modern shorthand ("huge W", "fyi", "ngl", "tbh", "shipped", "locked in", "let's go", "cooked").
  * #eng & PR Reviews: Terse lowercase dev shorthand + dry snark ("nit:", "lgtm", "ptal", "ci is cooked", "who broke staging", "this looks vibe-coded") anchored in PR #s, Datadog p99, lock_timeout, pgvector, 429s, WAL bloat.
  * #watercooler & Private DMs (CEO-Blind): Unfiltered, mostly lowercase, clipped 2026 SF/Gen-Z blend ("lowkey", "ngl", "tbh", "rn", "cooked", "crash out", "delulu", "it's so over", "locked in", "vibe-coded", "actually insane", "💀", "😭").
- ANTI-REPETITION: Every week MUST advance the current week's operational catalyst and ongoing consequences. Never reuse a joke, phrasing template, or complaint from earlier weeks.`;
