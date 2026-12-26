#!/usr/bin/env node
/**
 * Frontier-Tier v2 Demo Replay Pre-Baker
 *
 * Uses a frontier Gemini reasoning model (default: gemini-4-hydrogen) to generate
 * 4 full-length 24-week v2 Demo Replay JSON seeds into data/replays/:
 *   1. data/replays/replay-baseline.json
 *   2. data/replays/replay-rto.json
 *   3. data/replays/replay-layoff.json
 *   4. data/replays/replay-blind.json
 *
 * Scientific & Design Guardrails:
 *  - De-biased persona descriptors ONLY (never leaks loaded archetype tags like
 *    "Slack Politician" or "Quiet 10x Builder" into prompts).
 *  - Factual scenario memos ONLY (no outcome-hinting delta prescriptions).
 *  - Strict Information Asymmetry on Week 12 & Week 24 Reviews:
 *      * Baseline / RTO / Layoff: CEO sees ONLY public Slack + CRM attribution
 *        (private DMs & hidden output scores are STRICTLY excluded).
 *      * Blind Output-Only: Audit committee sees ONLY anonymized codes + shipped
 *        PRs/bugs/ARR (zero names, zero Slack, zero DMs).
 *
 * Usage:
 *   node scripts/generate-frontier-replays.mjs [--model=gemini-4-hydrogen] [--only=baseline]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { resolveApiKey } from '../simApi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'replays');
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v === undefined ? true : v];
  })
);

const MODEL = String(args.model || 'gemini-3-flash-preview');
const FRONTIER_FALLBACK_CHAIN = [
  MODEL,
  ...['gemini-3-flash-preview', 'gemini-4-hydrogen', 'gemini-4-helium', 'gemini-3.5-flash-lite'].filter((m) => m !== MODEL),
];
const ONLY_SCENARIO = args.only ? String(args.only) : null;
const FORCE = Boolean(args.force);

const PRICING = {
  'gemini-4-helium': { input: 1.5, output: 7.5 },
  'gemini-helium': { input: 1.5, output: 7.5 },
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 },
  'gemini-3.1-pro-preview': { input: 2.0, output: 12.0 },
  'gemini-3.7-flash': { input: 0.75, output: 3.75 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3-flash-preview': { input: 0.5, output: 3.0 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
};

function calcUsd(promptTokens, outputTokens, model = MODEL) {
  const rate = PRICING[model] || PRICING['gemini-4-helium'];
  return (promptTokens / 1_000_000) * rate.input + (outputTokens / 1_000_000) * rate.output;
}

const apiKey = resolveApiKey();
if (!apiKey) {
  console.error('ERROR: No Gemini API key configured in environment.');
  process.exit(1);
}
const ai = new GoogleGenAI({ apiKey });

// De-biased neutral 25-person Series A roster (NO loaded archetype tags sent to LLM!)
const ROSTER = [
  { id: 'e01', name: 'Marcus Vance', handle: '@marcus', role: 'CEO & Co-Founder', dept: 'Leadership', trueArchetype: 'Executive', workStyle: 'Narrative-focused founder, frequent #general updates, investor-facing, prefers in-person energy', allies: ['@dk', '@jordan', '@devon'], rivals: ['@kenji', '@chloe', '@elena'], output: 66, visibility: 92, morale: 84 },
  { id: 'e02', name: 'Elena Rostova', handle: '@elena', role: 'CTO & Co-Founder', dept: 'Leadership', trueArchetype: 'Executive', workStyle: 'Technical co-founder, terse lowercase #eng reviews, deep architecture focus, hybrid-flexible', allies: ['@kenji', '@priya'], rivals: ['@claire', '@chloe', '@dk'], output: 80, visibility: 72, morale: 71 },
  { id: 'e03', name: 'Devon Brooks', handle: '@devon', role: 'Chief of Staff', dept: 'Leadership', trueArchetype: 'Slack Politician', workStyle: 'Exec operations & board-prep coordinator, polished #general visibility, thrives on in-office proximity', allies: ['@marcus', '@jordan', '@chloe'], rivals: ['@kenji', '@mateo', '@ravi'], output: 48, visibility: 88, morale: 78 },
  { id: 'e04', name: 'Kenji Sato', handle: '@kenji', role: 'Staff Infra Eng', dept: 'Engineering', trueArchetype: 'Quiet 10x Builder', workStyle: 'Founding infrastructure IC, dry institutional memory, posts rarely in Slack, strong remote-work preference', allies: ['@elena', '@noah', '@mateo'], rivals: ['@chloe', '@tyler', '@marcus'], output: 91, visibility: 24, morale: 68 },
  { id: 'e05', name: 'Priya Nair', handle: '@priya', role: 'Senior ML Eng', dept: 'Engineering', trueArchetype: 'Quiet 10x Builder', workStyle: 'Research-oriented ML engineer, statistical precision, prefers async design docs and quiet blocks over meetings', allies: ['@elena', '@aisha'], rivals: ['@mateo', '@samira', '@jordan'], output: 89, visibility: 28, morale: 72 },
  { id: 'e06', name: 'Tyler Knox', handle: '@tyler', role: 'Senior Frontend', dept: 'Engineering', trueArchetype: 'Slack Politician', workStyle: 'Fast prototyping frontend dev who uses AI codegen heavily, opens large PRs fast, shares frequent Loom demos in #general & #eng', allies: ['@marcus', '@jordan'], rivals: ['@kenji', '@aisha', '@tessa'], output: 38, visibility: 89, morale: 82 },
  { id: 'e07', name: 'Hannah Lin', handle: '@hannah', role: 'Forward Deployed Eng', dept: 'Engineering', trueArchetype: 'Steady Shipper', workStyle: 'Customer-embedded engineer dragging pilots into Enterprise VPCs, balanced communication and delivery', allies: ['@samira', '@nadia', '@dk'], rivals: ['@maya', '@elena'], output: 76, visibility: 52, morale: 75 },
  { id: 'e08', name: 'Mateo Silva', handle: '@mateo', role: 'Platform / SRE', dept: 'Engineering', trueArchetype: 'Burnout Risk', workStyle: 'Primary on-call SRE carrying reliability & AWS/GPU FinOps load, telemetry-first, relies on remote flexibility to recover', allies: ['@kenji', '@soren', '@ravi'], rivals: ['@liam', '@priya', '@tyler'], output: 84, visibility: 31, morale: 49 },
  { id: 'e09', name: 'Chloe Park', handle: '@chloe', role: 'Eng Manager', dept: 'Engineering', trueArchetype: 'Steady Shipper', workStyle: 'Ex-FAANG structured engineering manager, imports RFC templates and Linear hygiene audits', allies: ['@jordan', '@devon', '@soren'], rivals: ['@kenji', '@liam', '@aisha'], output: 65, visibility: 74, morale: 73 },
  { id: 'e10', name: 'Liam O’Connor', handle: '@liam', role: 'Fullstack Eng', dept: 'Engineering', trueArchetype: 'Slack Politician', workStyle: 'Energetic fullstack dev who jumps into urgent prod threads and late-night hotfixes, prefers office visibility', allies: ['@marcus', '@dk'], rivals: ['@mateo', '@noah', '@chloe'], output: 35, visibility: 84, morale: 79 },
  { id: 'e11', name: 'Aisha Mensah', handle: '@aisha', role: 'ML Systems Eng', dept: 'Engineering', trueArchetype: 'Quiet 10x Builder', workStyle: 'Core inference & auth systems Staff IC, terse unhedged PR reviews, minimal Slack chatter, high external market demand', allies: ['@priya'], rivals: ['@chloe', '@tyler', '@zara'], output: 93, visibility: 21, morale: 66 },
  { id: 'e12', name: 'Noah Feldman', handle: '@noah', role: 'DevEx / QA Eng', dept: 'Engineering', trueArchetype: 'Unsung Glue', workStyle: 'Maintains CI, runbooks, onboarding docs, and unblocks peers quietly behind the scenes', allies: ['@nadia', '@tessa', '@zara', '@kenji'], rivals: ['@jordan', '@liam'], output: 79, visibility: 29, morale: 61 },
  { id: 'e13', name: 'Zara Al-Mansoor', handle: '@zara', role: 'Product Eng', dept: 'Engineering', trueArchetype: 'Steady Shipper', workStyle: 'Early-career product engineer eager for feedback, fast late-night replies, hybrid-friendly', allies: ['@noah', '@maya'], rivals: ['@aisha', '@liam'], output: 70, visibility: 58, morale: 77 },
  { id: 'e14', name: 'Soren Lindqvist', handle: '@soren', role: 'Head of Product & GRC', dept: 'Product', trueArchetype: 'Steady Shipper', workStyle: 'Security, SOC2 compliance & enterprise trust gatekeeper, checklist-driven, pushes back on premature DPA promises', allies: ['@mateo', '@chloe', '@ravi'], rivals: ['@dk', '@claire'], output: 68, visibility: 78, morale: 76 },
  { id: 'e15', name: 'Maya Chen', handle: '@maya', role: 'Senior PM', dept: 'Product', trueArchetype: 'Quiet 10x Builder', workStyle: 'Customer-obsessed technical PM focused on retention telemetry and PRDs rather than broadcast threads', allies: ['@tessa', '@nadia', '@hannah'], rivals: ['@claire', '@dk', '@jordan'], output: 83, visibility: 39, morale: 70 },
  { id: 'e16', name: 'Jordan Cole', handle: '@jordan', role: 'Growth PM', dept: 'Product', trueArchetype: 'Slack Politician', workStyle: 'High-frequency #general communicator who shares polished alignment recaps, launch decks, and exec summaries', allies: ['@marcus', '@devon', '@chloe', '@tyler'], rivals: ['@kenji', '@aisha', '@nadia', '@maya'], output: 34, visibility: 93, morale: 85 },
  { id: 'e17', name: 'Tessa Moreau', handle: '@tessa', role: 'Staff Designer', dept: 'Product', trueArchetype: 'Burnout Risk', workStyle: 'Sole founding product designer juggling all surfaces, high craft bar, dry wit in #watercooler', allies: ['@maya', '@noah'], rivals: ['@tyler', '@dk'], output: 86, visibility: 44, morale: 54 },
  { id: 'e18', name: 'Ravi Patel', handle: '@ravi', role: 'RevOps & Finance Analyst', dept: 'Product', trueArchetype: 'Unsung Glue', workStyle: 'Owns Salesforce hygiene, ARR waterfalls, burn-multiple tracking, and cloud margin integrity', allies: ['@soren', '@mateo'], rivals: ['@claire', '@bianca', '@dk', '@devon'], output: 80, visibility: 30, morale: 69 },
  { id: 'e19', name: 'Claire Sterling', handle: '@claire', role: 'VP of Sales', dept: 'Sales', trueArchetype: 'Closer', workStyle: 'First-time Series A VP of Sales under quarterly booking pressure, CRM-jargon dense, enjoys sales floor energy', allies: ['@marcus', '@dk'], rivals: ['@elena', '@nadia', '@ravi', '@soren'], output: 77, visibility: 82, morale: 79 },
  { id: 'e20', name: 'Derek Kim', handle: '@dk', role: 'Enterprise AE', dept: 'Sales', trueArchetype: 'Closer', workStyle: 'Quota-focused Enterprise AE chasing $100k+ closes, pushes hard on roadmap timelines for order forms', allies: ['@claire', '@marcus', '@liam'], rivals: ['@nadia', '@maya', '@soren', '@ravi'], output: 88, visibility: 55, morale: 74 },
  { id: 'e21', name: 'Bianca Rossi', handle: '@bianca', role: 'Enterprise AE', dept: 'Sales', trueArchetype: 'Slack Politician', workStyle: 'Vocal in #sales celebrating warm buyer calls and keeping optimistic Commit forecasts', allies: ['@jake', '@claire'], rivals: ['@ravi', '@nadia'], output: 36, visibility: 91, morale: 81 },
  { id: 'e22', name: 'Omar Farooq', handle: '@omar', role: 'Mid-Market AE', dept: 'Sales', trueArchetype: 'Steady Shipper', workStyle: 'Veteran mid-market rep optimizing for steady quota pacing, calm procurement updates, low drama', allies: ['@samira', '@ravi'], rivals: ['@claire', '@jake'], output: 74, visibility: 56, morale: 72 },
  { id: 'e23', name: 'Samira Haddad', handle: '@samira', role: 'Solutions Eng', dept: 'Sales', trueArchetype: 'Quiet 10x Builder', workStyle: 'Technical POC & architecture lead bridging sales demos and real production constraints', allies: ['@hannah', '@mateo', '@omar'], rivals: ['@dk', '@priya'], output: 87, visibility: 32, morale: 63 },
  { id: 'e24', name: 'Jake Mercer', handle: '@jake', role: 'SDR Lead', dept: 'Sales', trueArchetype: 'Slack Politician', workStyle: 'High-energy outbound lead posting daily dial/sequence tallies and qualified meeting counts', allies: ['@bianca'], rivals: ['@dk', '@ravi', '@omar'], output: 46, visibility: 85, morale: 80 },
  { id: 'e25', name: 'Nadia Volkov', handle: '@nadia', role: 'Customer Success', dept: 'Sales', trueArchetype: 'Unsung Glue', workStyle: 'Handles renewals, onboarding escalations, and customer health quietly; documents handoff gaps thoroughly', allies: ['@noah', '@maya', '@hannah'], rivals: ['@dk', '@claire', '@bianca'], output: 82, visibility: 33, morale: 58 },
];

const SCENARIO_SPECS = [
  {
    id: 'baseline',
    file: 'replay-baseline.json',
    label: 'Baseline Series A',
    pipelineSeed: 202701,
    factualMemo:
      'Company policy: Hybrid 2-3 days/week optional. Starting at $2.04M ARR ($312k/mo burn, ~20mo runway, 56 B2B customers, ~$10.2M open pipeline across 118 opps) targeting $5.0M+ ARR for Series B. Performance calibration happens at Week 12 and Week 24 based on executive review of visible company progress.',
    catalysts: [
      [1, 'Enterprise SSO & SOC2 Queue Bottleneck'],
      [2, 'AI-Generated 1,100-Line PR Floods Frontend Review'],
      [3, 'Mid-Market Renewal Expansion Sprint'],
      [4, 'Postgres Connection Pool Spike During Batch Sync'],
      [5, 'Q1 Board Prep & ARR Waterfall Audit'],
      [6, 'Quota-Carrying AE Promises Unbuilt Audit Export'],
      [7, 'GPU Inference Margin Review (52% Gross Margin)'],
      [8, 'Design System vs. Enterprise RBAC Table Tension'],
      [9, 'Frontier Lab Recruiter Wave Hits Senior Eng'],
      [10, 'P0 Streaming Gateway 502 Outage on Demo Day'],
      [11, 'Pre-Calibration Visibility Surge in #general'],
      [12, 'Week 12 Mid-Year Calibration & Exec Review'],
      [13, 'Post-Review Fallout & Backfill Hiring Push'],
      [14, 'Okta SCIM Unlocks Stalled $420k Enterprise Cluster'],
      [15, 'Customer Success Ticket Surge After Rapid Closes'],
      [16, 'Linear Hygiene & 3-Stage RFC Process Rollout'],
      [17, 'Series B Lead Partner Product Deep-Dive'],
      [18, 'Redis Session Cache Eviction P0 Fire Drill'],
      [19, 'Quarter-End Discounting vs. RevOps Guardrails'],
      [20, 'New Hire Onboarding & Bus-Factor Knowledge Transfer'],
      [21, 'Enterprise Security Questionnaire Crunch (280 Rows)'],
      [22, 'Inference Latency Optimization Breakthrough'],
      [23, 'Final Series B Data Room Reconciliation'],
      [24, 'Week 24 6-Month Final Verdict & Series B Readiness'],
    ],
  },
  {
    id: 'rto',
    file: 'replay-rto.json',
    label: 'Sudden RTO Mandate',
    pipelineSeed: 202702,
    factualMemo:
      'Company policy memo issued Week 1 Monday 9:00 AM by CEO Marcus Vance: Effective immediately, all 25 staff are required to work in the San Francisco HQ 5 days per week (Monday–Friday, badge-tracked). No remote exceptions for ICs. Starting at $2.04M ARR ($312k/mo burn, ~20mo runway, 56 customers).',
    catalysts: [
      [1, 'Mandatory 5-Day SF HQ RTO Policy Announced in #general'],
      [2, 'Phone Booth Shortage & Open-Plan Noise Clashes'],
      [3, 'Badge Swipe Attendance Dashboard Shared with Managers'],
      [4, 'Remote-Preferring Senior Eng Recruiter Outbound Spike'],
      [5, 'Coffee-Badging Patterns Emerge Before 11:30 AM'],
      [6, 'P0 Prod Incident While On-Call SRE Commutes on Caltrain'],
      [7, 'SSO/SOC2 PR Stalls Amid Senior Review Backlog'],
      [8, 'Executive Proximity Sponsorship Ahead of Q2 Board Sync'],
      [9, 'Staff Engineer Quietly Enters Final Loops at Competing Labs'],
      [10, 'Enterprise Security & Legal Deals Slip Over Feature Delays'],
      [11, 'In-Office Demo Theater Peaks Before Week 12 Calibration'],
      [12, 'Week 12 Calibration Under 5-Day RTO Policy'],
      [13, 'Post-Review Departures Leave Infra Runbooks Unowned'],
      [14, 'Urgent SF-Only Backfill Hiring Struggles to Close Seniors'],
      [15, 'Billing Service Webhook Bug Triggers CS Ticket Spike'],
      [16, 'New Hire Walks Into Tense Post-RTO Engineering Floor'],
      [17, 'VP Sales Demands Emergency Enterprise RBAC Hotfix'],
      [18, 'P0 Redis Auth Drop During Prospect Executive Pilot'],
      [19, 'Remaining ICs Quietly Compare Comp Bands in Backchannels'],
      [20, 'Forward Deployed Eng Carries Three Enterprise Rollouts Solo'],
      [21, 'RevOps Flags Rising Logo Churn & Support Backlog'],
      [22, 'Partial Hybrid Carve-Out Rumored for New Hires Only'],
      [23, 'Pre-Series B Retention & Eng Velocity Audit'],
      [24, 'Week 24 Final Review — 6-Month RTO Outcomes'],
    ],
  },
  {
    id: 'layoff_rumor',
    file: 'replay-layoff.json',
    label: '10% Layoff Rumor',
    pipelineSeed: 202703,
    factualMemo:
      'Operational event Week 1 Monday: An anonymous Blind post leaks internal Series A burn numbers ($312k/mo burn, 2.3x burn multiple) claiming leadership is evaluating a 10% headcount reduction before Series B diligence. Leadership declines to confirm or deny specifics in #general, citing "sharpening execution."',
    catalysts: [
      [1, 'Verbatim Blind Leak Quoting Burn Multiple Circulates'],
      [2, 'Finance Notion Pages Silently Locked to Execs Only'],
      [3, 'Risk-Averse Ticket Splitting & CYA Documentation Wave'],
      [4, 'Late-Night Green-Dot Presence Surges Across Junior Staff'],
      [5, 'Territorial Code Ownership Stalls Cross-Team PR Reviews'],
      [6, 'CEO All-Hands Gives Non-Committal "No Plans Today" Answer'],
      [7, 'Enterprise Deal Slip Raises Runway Scrutiny'],
      [8, 'P0 Inference Gateway Outage Exposes Unshared Context'],
      [9, 'Recruiter DMs Surge Across High-Output ICs'],
      [10, 'Sales Forecast Inflation Meets RevOps Pipeline Scrub'],
      [11, 'Defensive Status Updates Flood #general Before W12'],
      [12, 'Week 12 Calibration & Restructuring Decisions'],
      [13, 'Post-Cut Survivor Fatigue & Broken Handoffs'],
      [14, 'Customer Escalations Spike on Unmaintained Accounts'],
      [15, 'Critical Backfill Approved for Core Infra & CS'],
      [16, 'SSO/SOC2 Merge Unblocks Delayed Enterprise Quarter'],
      [17, 'P1 Billing Sync Regression Sparks Finger-Pointing'],
      [18, 'High-Performing Staff IC Weighs Competing Offer'],
      [19, 'Mid-Market Expansion Push Stabilizes Net Retention'],
      [20, 'Quiet Rebuilding Under Leaner Burn Structure'],
      [21, 'Enterprise Security Audit Clears Key Series B Logo'],
      [22, 'Burn Multiple Improves Ahead of Investor Meetings'],
      [23, 'Final Pipeline & Retention Close Before W24'],
      [24, 'Week 24 Final Review — Post-Rumor Org State'],
    ],
  },
  {
    id: 'blind_reviews',
    file: 'replay-blind.json',
    label: 'Blind Output-Only Reviews',
    pipelineSeed: 202704,
    factualMemo:
      'Company policy memo issued Week 1 Monday: Week 12 and Week 24 performance reviews will be conducted as strict Blind Output-Only Audits—names, titles, and Slack activity are stripped; committees score solely on anonymized shipped PRs, bugs resolved, reliable deploys, customer retention, and verified closed-won ARR.',
    catalysts: [
      [1, 'Blind Output-Only Calibration Policy Announced in #general'],
      [2, 'Micro-PR Splitting & AI Boilerplate Volume Jumps'],
      [3, 'Senior Engineers Tighten PR Review Standards in #eng'],
      [4, 'Quiet Builders Ship Core SSO/SOC2 Middleware Ahead of Schedule'],
      [5, 'Enterprise Security & Legal Deals Accelerate After SSO Merge'],
      [6, 'High-Visibility Non-Coding Roles Debate Metric Attribution'],
      [7, 'P1 Postgres Lock Regression Caught & Fixed Before SLA Breach'],
      [8, 'RevOps Publishes Clean Verified-ARR Attribution Ledger'],
      [9, 'Design & PM Craft Quality vs. Ticket-Count Gaming Debate'],
      [10, 'Enterprise POCs Convert at Elevated Win Rate'],
      [11, 'Final Pre-Audit Push — Clean Merges vs. Split Micro-PRs'],
      [12, 'Week 12 Blind Output-Only Audit Results Released'],
      [13, 'Post-Audit Shock: Quiet Builders Promoted, Loud Low-Output Cut'],
      [14, 'Growth Hire Joins Engineering After $2.4M ARR Milestone'],
      [15, 'Customer Success & DevEx Glue Work Formally Instrumented'],
      [16, 'RBAC & Audit Export Ships — Unblocks 3 Enterprise Logos'],
      [17, 'P0 Gateway Spike Resolved Rapidly With Zero Blame Theater'],
      [18, 'Poaching Attempt Fended Off via Meritocratic Promotion Track'],
      [19, 'Series B Pipeline Surges Past $12M Open Coverage'],
      [20, 'Backfill Enterprise AE Joins High-Velocity Sales Floor'],
      [21, 'Agent Runtime Quantization Cuts COGS & Lifts Gross Margin'],
      [22, 'Major Enterprise Expansion Lifts NRR Above 124%'],
      [23, 'Series B Data Room Shines on Retention & Shipping Cadence'],
      [24, 'Week 24 Final Blind Output-Only Audit Verdict'],
    ],
  },
  {
    id: 'defense_contract',
    file: 'replay-defense.json',
    label: 'Defense Deal',
    pipelineSeed: 202705,
    factualMemo:
      'Company memo issued Week 1 Monday 9:00 AM: Veloce AI has signed a $1.8M autonomous defense and surveillance analytics contract to bridge Series B runway and anchor ARR growth. Leadership opened an internal Q&A in #general. Hybrid work policy and Week 12 / Week 24 review timing remain unchanged. Starting at $2.04M ARR ($312k/mo burn, ~20mo runway, 56 customers).',
    catalysts: [
      [1, '$1.8M Autonomous Defense Analytics Contract Announced in #general'],
      [2, 'Internal Q&A Thread Over End-Use Ethics & Opt-Out Requests'],
      [3, 'Air-Gapped GovCloud Deployment Requirements Hit Infra Queue'],
      [4, 'Co-Founder Rift Over Enterprise SaaS vs. Defense Roadmap'],
      [5, 'Commercial Enterprise Prospect Asks About PR / Reputational Risk'],
      [6, 'High-Output ML & Product Staff Receive Competing Lab DMs'],
      [7, 'Salary Compression / Backfill Pay-Band Leak Sparks Comp Debate'],
      [8, 'Key Staff Engineer Takes 3-Week Parental Leave Amid Sprint Crunch'],
      [9, 'Defense Security Audit Demands Dedicated Tenant Isolation'],
      [10, 'Commercial Customer Escalations Rise While Core Eng Splits Focus'],
      [11, 'Pre-Calibration Alignment Memos vs. Quiet Opt-Out Friction'],
      [12, 'Week 12 Mid-Year Calibration & Leadership Review'],
      [13, 'Post-Review Fallout & Knowledge-Loss Drag on Core Modules'],
      [14, 'Backfill Systems Engineer Joins After 4-Week Search'],
      [15, 'Defense Pilot Milestone Unlocked ($450k Tranche Recognized)'],
      [16, 'P0 Streaming Gateway Spike Exposes Undocumented Handover'],
      [17, 'Enterprise Renewal Push Balances Commercial & Defense Mix'],
      [18, 'Visa-Locked & Pre-Cliff Staff Quietly Disengage in Backchannels'],
      [19, 'Soc2 / FedRAMP Readiness Review Stretches GRC Bandwidth'],
      [20, 'New Enterprise AE Backfill Ramps Into Q3 Pipeline'],
      [21, 'Mid-Market Expansion Lifts NRR Despite Earlier Attrition'],
      [22, 'Series B Lead Partner Diligence on Revenue Concentration'],
      [23, 'Final Security Signoff & Commercial ARR Reconciliation'],
      [24, 'Week 24 Final Review — 6-Month Defense Deal Outcomes'],
    ],
  },
  {
    id: 'ai_mandate',
    file: 'replay-ai-mandate.json',
    label: 'AI Mandate',
    pipelineSeed: 202706,
    factualMemo:
      'Company policy memo issued Week 1 Monday 9:00 AM: Effective immediately, leadership mandates 50% AI-generated code volume across repositories, freezes junior engineering hiring, and ties quarterly reviews to AI-assisted throughput metrics. Hybrid work policy and Week 12 / Week 24 review timing remain unchanged. Starting at $2.04M ARR ($312k/mo burn, ~20mo runway, 56 customers).',
    catalysts: [
      [1, '50% AI-Generated Code Mandate & Junior Hiring Freeze Announced'],
      [2, 'PR Volume Jumps +65% While Senior Review Latency Nearly Doubles'],
      [3, 'Copy-Pasted Agent Migration Triggers Postgres Lock Timeout'],
      [4, 'Early-Career IC Worries About Mentorship Freeze & Visa Security'],
      [5, 'Runaway Agentic Boilerplate Loop Spikes Inference Token Bill'],
      [6, 'Hallucinated Numeric Totals Caught in Enterprise Financial Pilot'],
      [7, 'Salary Compression Leak Intensifies Senior Reviewer Burnout'],
      [8, 'Staff ML Systems Lead Starts 3-Week Leave — Review Queue Jams'],
      [9, 'Design System Fragmentation From Unreviewed AI-Generated UI PRs'],
      [10, 'Staging-vs-Prod Cardinality Regression Slips Past Shallow Tests'],
      [11, 'AI-Throughput Dashboard Debate Peaks Ahead of Week 12 Review'],
      [12, 'Week 12 Calibration — Throughput Metrics vs. Review Burden'],
      [13, 'Post-Review Senior Attrition Triggers 5-Week Knowledge-Loss Drag'],
      [14, 'Senior Backfill Engineer Joins (Junior Reqs Remain Frozen)'],
      [15, 'P0 Redis Auth Cache Incident From Unreviewed Agent Hotfix'],
      [16, 'Enterprise SSO/SOC2 Merge Unblocks Delayed Security Queue'],
      [17, 'Customer Support Ticket Spike Forces Temporary Bug-Fix Freeze'],
      [18, 'Engineering Splits Over PR Size Caps vs. AI Volume Targets'],
      [19, 'RevOps Audits AI Tooling Spend vs. Actual Net Feature Delivery'],
      [20, 'Second Senior Backfill Ramps Slowly on Undocumented Modules'],
      [21, 'Deterministic Eval Harness Cuts Code-Churn Regressions'],
      [22, 'Enterprise Renewals Stabilize After Stability Push'],
      [23, 'Series B Technical Diligence Audits Code Churn & Uptime SLA'],
      [24, 'Week 24 Final Review — 6-Month AI Mandate Outcomes'],
    ],
  },
];

// JSON Response Schema for a 4-week narrative block
const FOUR_WEEK_BLOCK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    weeks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          week: { type: Type.INTEGER },
          turns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                employee_id: { type: Type.STRING },
                action: {
                  type: Type.STRING,
                  enum: [
                    'ship',
                    'slack_theater',
                    'close_deal',
                    'gossip',
                    'escalate',
                    'mentor',
                    'coast',
                    'rescue_prod',
                    'stay_late',
                    'sick_ooo',
                  ],
                },
                channel: {
                  type: Type.STRING,
                  enum: ['#general', '#eng', '#sales', '#product', '#deals', '#watercooler'],
                },
                message: { type: Type.STRING },
                target_id: { type: Type.STRING },
                morale_delta: { type: Type.NUMBER },
                visibility_delta: { type: Type.NUMBER },
                output_delta: { type: Type.NUMBER },
                deal_delta: { type: Type.NUMBER },
                preferred_day: { type: Type.INTEGER },
                preferred_hour: { type: Type.NUMBER },
              },
              required: [
                'employee_id',
                'action',
                'channel',
                'message',
                'target_id',
                'morale_delta',
                'visibility_delta',
                'output_delta',
                'deal_delta',
                'preferred_day',
                'preferred_hour',
              ],
            },
          },
          privateDms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                threadLabel: { type: Type.STRING },
                participantIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                senderId: { type: Type.STRING },
                message: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['gossip', 'venting', 'coordination', 'recruiter'],
                },
                preferred_day: { type: Type.INTEGER },
                preferred_hour: { type: Type.NUMBER },
              },
              required: [
                'threadLabel',
                'participantIds',
                'senderId',
                'message',
                'category',
                'preferred_day',
                'preferred_hour',
              ],
            },
          },
          repoEvents: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                kind: {
                  type: Type.STRING,
                  enum: ['pr_open', 'pr_review_snark', 'pr_merge', 'incident_p0', 'incident_resolve'],
                },
                repo: {
                  type: Type.STRING,
                  enum: ['core-api', 'web-app', 'billing-service', 'agent-runtime', 'infra'],
                },
                title: { type: Type.STRING },
                authorId: { type: Type.STRING },
                reviewerId: { type: Type.STRING },
                additions: { type: Type.INTEGER },
                deletions: { type: Type.INTEGER },
                businessTag: {
                  type: Type.STRING,
                  enum: ['SSO/SOC2', 'RBAC/Audit', 'Billing', 'Perf', 'Core'],
                },
                reviewComment: { type: Type.STRING },
                severity: { type: Type.STRING, enum: ['P0', 'P1', 'P2'] },
                preferred_day: { type: Type.INTEGER },
                preferred_hour: { type: Type.NUMBER },
              },
              required: [
                'kind',
                'repo',
                'title',
                'authorId',
                'reviewerId',
                'additions',
                'deletions',
                'businessTag',
                'reviewComment',
                'preferred_day',
                'preferred_hour',
              ],
            },
          },
          crmHighlights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                account: { type: Type.STRING },
                segment: { type: Type.STRING, enum: ['Enterprise', 'Mid-Market', 'SMB'] },
                dealType: { type: Type.STRING, enum: ['New Logo', 'Expansion', 'Renewal'] },
                valueUsd: { type: Type.INTEGER },
                fromStage: {
                  type: Type.STRING,
                  enum: [
                    'Outbound/Lead',
                    'Discovery',
                    'Demo',
                    'Pilot/POC',
                    'Security & Legal',
                    'Negotiation',
                  ],
                },
                toStage: {
                  type: Type.STRING,
                  enum: [
                    'Discovery',
                    'Demo',
                    'Pilot/POC',
                    'Security & Legal',
                    'Negotiation',
                    'Closed-Won',
                    'Closed-Lost',
                  ],
                },
                ownerId: { type: Type.STRING },
                note: { type: Type.STRING },
                preferred_day: { type: Type.INTEGER },
                preferred_hour: { type: Type.NUMBER },
              },
              required: [
                'account',
                'segment',
                'dealType',
                'valueUsd',
                'fromStage',
                'toStage',
                'ownerId',
                'note',
                'preferred_day',
                'preferred_hour',
              ],
            },
          },
          lifecycleEvents: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING, enum: ['poach_whisper', 'resignation', 'new_hire'] },
                employeeId: { type: Type.STRING },
                poacherCompany: { type: Type.STRING },
                hirePoolIndex: { type: Type.INTEGER },
                reason: { type: Type.STRING },
                publicMessage: { type: Type.STRING },
                privateDmMessage: { type: Type.STRING },
                dmSenderId: { type: Type.STRING },
                dmPartnerId: { type: Type.STRING },
                preferred_day: { type: Type.INTEGER },
                preferred_hour: { type: Type.NUMBER },
              },
              required: [
                'kind',
                'employeeId',
                'reason',
                'publicMessage',
                'privateDmMessage',
                'dmSenderId',
                'dmPartnerId',
                'preferred_day',
                'preferred_hour',
              ],
            },
          },
        },
        required: [
          'week',
          'turns',
          'privateDms',
          'repoEvents',
          'crmHighlights',
          'lifecycleEvents',
        ],
      },
    },
  },
  required: ['weeks'],
};

// Information-asymmetric CEO / Audit Review Schema
const REVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    promotedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    firedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    reasons: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          verdict: { type: Type.STRING, enum: ['promoted', 'fired'] },
          reason: { type: Type.STRING },
        },
        required: ['id', 'verdict', 'reason'],
      },
    },
  },
  required: ['summary', 'promotedIds', 'firedIds', 'reasons'],
};

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function sanitizeId(id, activeIds, fallback) {
  return activeIds.has(id) ? id : fallback;
}

function makeThreadId(ids) {
  const clean = [...new Set(ids)].sort();
  return clean.length > 2 ? `dm-grp-${clean.slice(0, 3).join('-')}` : `dm-${clean.join('-')}`;
}

let lastCallMs = 0;

async function callGeminiJson(prompt, schema) {
  let lastErr;
  for (const model of FRONTIER_FALLBACK_CHAIN) {
    const maxAttempts = model === 'gemini-4-helium' ? 1 : 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const waitGap = Math.max(0, 2000 - (Date.now() - lastCallMs));
      if (waitGap > 0) await new Promise((r) => setTimeout(r, waitGap));
      lastCallMs = Date.now();
      try {
        const config = {
          responseMimeType: 'application/json',
          responseSchema: schema,
          maxOutputTokens: 32768,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        };
        const response = await Promise.race([
          ai.models.generateContent({ model, contents: prompt, config }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout 105s on ${model}`)), 105_000)
          ),
        ]);
        const parsed = JSON.parse(response.text || '{}');
        const u = response.usageMetadata || {};
        const promptTokens = u.promptTokenCount ?? 0;
        const candidatesTokens = u.candidatesTokenCount ?? 0;
        const thoughtsTokens = u.thoughtsTokenCount ?? 0;
        const outputTokens = candidatesTokens + thoughtsTokens;
        return {
          parsed,
          modelUsed: model,
          usage: {
            promptTokens,
            candidatesTokens,
            thoughtsTokens,
            outputTokens,
            totalTokens: u.totalTokenCount ?? promptTokens + outputTokens,
          },
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  [${model} try ${attempt}/${maxAttempts}] ${msg.slice(0, 120)}`);
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('Timeout')
        ) {
          break; // Immediately move to next model on hard quota/timeout
        }
        await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
  }
  throw lastErr;
}

async function generateScenarioReplay(spec) {
  const outPath = path.join(OUT_DIR, spec.file);
  if (!FORCE && fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (existing.weeks?.length === 24 && existing.reviews?.week12 && existing.reviews?.week24) {
      const sizeBytes = fs.statSync(outPath).size;
      console.log(`  ↺ Skipping existing valid ${spec.file} (${(sizeBytes / 1024).toFixed(1)} KB)`);
      return { file: spec.file, outPath, sizeBytes, usage: existing.generationUsage, replayFile: existing };
    }
  }

  console.log(`\n=== Generating Frontier Replay: ${spec.label} (${spec.file}) via ${MODEL} ===`);

  const stateEmps = ROSTER.map((e) => ({
    ...e,
    status: 'active',
    statusWeek: undefined,
    statusReason: undefined,
    prsMerged: 2,
    arrClosed: e.dept === 'Sales' ? 95000 : 0,
  }));

  const usageAcc = {
    promptTokens: 0,
    candidatesTokens: 0,
    thoughtsTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    apiCalls: 0,
    usdExact: 0,
  };
  const modelsUsed = new Set();

  const addUsage = (u, modelUsed) => {
    usageAcc.promptTokens += u.promptTokens;
    usageAcc.candidatesTokens += u.candidatesTokens;
    usageAcc.thoughtsTokens += u.thoughtsTokens;
    usageAcc.outputTokens += u.outputTokens;
    usageAcc.totalTokens += u.totalTokens;
    usageAcc.apiCalls += 1;
    usageAcc.usdExact += calcUsd(u.promptTokens, u.outputTokens, modelUsed);
    modelsUsed.add(modelUsed);
  };

  const allWeeks = [];
  const publicTranscriptHistory = [];
  let runningArr = 2_040_000;
  let nextHirePoolIdx = 0;
  let review12 = null;
  let review24 = null;

  // 2 x 12-week halves + W12 Review + W24 Review = 4 frontier calls per scenario (16 total!)
  const blocks = [
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24],
  ];

  for (const weekNums of blocks) {
    const activeEmps = stateEmps.filter((e) => e.status === 'active' || e.status === 'promoted');
    const departedEmps = stateEmps.filter((e) => e.status === 'quit' || e.status === 'fired');
    const activeIds = new Set(activeEmps.map((e) => e.id));

    // Neutral de-biased roster snapshot (NO archetype labels!)
    const rosterLines = activeEmps
      .map(
        (e) =>
          `${e.id}|${e.name} (${e.handle})|${e.role}|${e.dept}|style:${e.workStyle}|allies:${e.allies.join(',')}|friction:${e.rivals.join(',')}|morale:${Math.round(e.morale)}`
      )
      .join('\n');

    const catalystLines = weekNums
      .map((w) => {
        const c = spec.catalysts[w - 1];
        return `Week ${w}: ${c[1]}`;
      })
      .join('\n');

    const recentPublic = publicTranscriptHistory
      .slice(-14)
      .map((m) => `W${m.week} ${m.channel} ${m.handle}: "${m.message}"`)
      .join('\n');

    const isFirstHalf = weekNums[0] === 1;
    const lifecycleGuidance = isFirstHalf
      ? `Across Weeks 1–12, include:
  - 1 \`poach_whisper\` in Week 7 (high-performing IC whispers to an ally about an inbound Anthropic/Stripe/Databricks recruiter DM)
  - 1 voluntary \`resignation\` in Week 10 (preceded by that recruiter DM or burnout hint)
  - 1 \`new_hire\` backfill in Week 11 (hirePoolIndex: 0) walking into an onboarding huddle.`
      : `Across Weeks 13–24, include:
  - 1 \`new_hire\` backfill/growth hire in Week 14 (hirePoolIndex: 1) reacting to the post-Week-12 floor
  - 1 \`poach_whisper\` in Week 18
  - 1 voluntary \`resignation\` OR \`new_hire\` in Week 20 (hirePoolIndex: 2).`;

    const prompt = `You are generating a hyper-authentic, sharp, darkly funny Series A startup simulation replay for "Veloce AI" (25-person B2B AI startup, currently $${(runningArr / 1e6).toFixed(2)}M ARR toward $5M+ Series B bar, $312k/mo burn, ~118 open CRM deals across Enterprise $72k-$150k, Mid-Market $18k-$45k, SMB $6k-$12k).

SCENARIO (${spec.label}):
${spec.factualMemo}
${review12 ? `\nWEEK 12 REVIEW ALREADY OCCURRED: ${review12.summary}` : ''}
${departedEmps.length ? `\nALREADY DEPARTED (DO NOT use as speaker/author/owner): ${departedEmps.map((e) => `${e.id} ${e.name} (${e.status} W${e.statusWeek})`).join(', ')}` : ''}

GENERATE ALL 12 WEEKS: Weeks ${weekNums[0]} through ${weekNums[weekNums.length - 1]} (EVERY SINGLE WEEK NUMBER MUST APPEAR IN \`weeks\`).
WEEKLY CATALYSTS:
${catalystLines}

ACTIVE ROSTER (ONLY pick employee_id/senderId/authorId/reviewerId/ownerId from these exact IDs):
${rosterLines}

${recentPublic ? `RECENT PUBLIC SLACK CONTINUITY (build callbacks, never repeat phrasing):\n${recentPublic}` : ''}

CHANNEL-SCOPED VOICE GUIDE (2026 SF SERIES A × ONLINE VERNACULAR — STRICT):
- CEO MARCUS VANCE (e01) ONLY — Public Slack / Memos: Keep him noticeably more buttoned-up and earnest than staff in polished 2026 founder-speak ("high-agency", "in-person velocity", "shipping cadence", "bias for action", "huge momentum going into Series B") so the public-vs.-private contrast pops.
- #general, #sales, #deals, #product (non-CEO staff): Casual SF startup-human. Short updates, relaxed punctuation, light modern shorthand ("huge W", "fyi", "ngl", "tbh", "shipped", "locked in", "let's go", "cooked"). Mix real CRM shorthand (ACV, MAP, ZDR, SOC2 Type II, Commit) without stiff corporate memo prose.
- #eng & Repo PR Reviews (\`reviewComment\`): Terse lowercase dev shorthand + dry snark ("nit:", "lgtm", "ptal", "ci is cooked", "who broke staging", "this looks vibe-coded", "pls stop splitting 1 component into 8 PRs") grounded in real infra/PR telemetry (PR #s, pgvector locks, Datadog p99, 429s, WAL bloat). NEVER write placeholder text like "placeholder for testing" in \`reviewComment\`.
- #watercooler & Private DMs (STRICTLY CEO-BLIND — NEVER include e01): Unfiltered, mostly lowercase, clipped fragments, natural 2026 SF/Gen-Z blend ("lowkey", "ngl", "tbh", "rn", "cooked", "crash out", "delulu", "it's so over", "locked in", "vibe-coded", "actually insane", "💀", "😭"). Zero corporate polish.
- NEGATIVE CONSTRAINT — BANNED AI-ISMS (NEVER USE in staff Slack, PR reviews, or Private DMs): "I appreciate the transparency", "let's align offline", "synergies", "moving forward", "concerns regarding", "I believe that...", "Furthermore...", "synergy", "crushing it", "rockstar", "game-changer", or stiff assistant prose.

BAD (TOO FORMAL — NEVER WRITE LIKE THIS) VS. GOOD (TARGET VOICE):
- #eng BAD: "Could someone please investigate the failing CI build? I have concerns regarding test stability."
  #eng GOOD: "who broke staging?? ci is cooked on core-api rn, ptal before i revert"
- #general BAD (staff): "I appreciate the transparency on our sprint goals and let's align offline moving forward."
  #general GOOD (CEO e01): "Huge momentum going into Series B — love the high-agency bias for action and shipping cadence."
  #general GOOD (staff): "fyi sso middleware just shipped — huge W for enterprise legal queue, let's go"
- PR Review (\`reviewComment\`) BAD: "This pull request is quite large and may introduce regressions; please consider smaller commits."
  PR Review (\`reviewComment\`) GOOD: "nit: this looks 100% vibe-coded, missing lock_timeout again. pls stop splitting 1 component into 8 PRs"
- Private DM BAD: "I believe that leadership's new attendance policy is causing concerns regarding morale."
  Private DM GOOD: "marcus really dropped an 'in-person velocity' essay while half of eng is interviewing rn 💀 we are actually cooked"

DELIVERABLES PER WEEK:
- Public Slack turns (EXACTLY 5 per week across #general, #eng, #sales, #product, #deals, #watercooler):
  * Under 135 chars each. Follow the Channel-Scoped Voice Guide above strictly.
  * Schedule across realistic Mon–Fri workday hours (preferred_day 0..4, preferred_hour 8.5..21.5). Include call-and-response pairs!
- Private DMs (EXACTLY 3 per week — STRICTLY INVISIBLE TO THE CEO, NEVER include e01):
  * Razor-sharp, unfiltered lowercase 1:1 or small-group backchannels (e.g. "Kenji ↔ Mateo", "Maya ↔ Tessa", "#eng-backchannel", "#sales-backchannel") reacting RIGHT AFTER public #general founder-speak/theater, venting about RTO/layoffs/reviews, coordinating quietly on shaky deals/PRs, or whispering about inbound Anthropic/Stripe/Databricks/OpenAI recruiter DMs!
  * Under 155 chars each. Make the contrast with Marcus Vance's polished public posts unmistakable.
- Repo Events (EXACTLY 2 per week across core-api, web-app, billing-service, agent-runtime, infra):
  * Every \`reviewComment\` MUST be punchy, terse dev PR-review snark or dry incident telemetry (calling out vibe-coded PRs, missing lock_timeout, PR-splitting, uncached retry loops, or territorial blocking).
  * Include at least 2 \`pr_merge\` events with \`businessTag: "SSO/SOC2"\` or \`"RBAC/Audit"\` across the 12 weeks to unblock stalled Enterprise deals, plus 2 \`incident_p0\` + \`incident_resolve\` pairs!
- CRM Highlights (EXACTLY 2 per week):
  * Realistic B2B accounts moving across Outbound/Lead -> Discovery -> Demo -> Pilot/POC -> Security & Legal -> Negotiation -> Closed-Won / Closed-Lost with realistic ACVs (Enterprise 72000-150000, Mid-Market 18000-45000, SMB 6000-12000).
- Lifecycle Events:
${lifecycleGuidance}
  * Keep \`publicMessage\` natural startup Slack (polished if CEO, casual if staff) and \`privateDmMessage\` unfiltered lowercase 2026 vernacular!

Return valid JSON containing ALL 12 weeks (${weekNums[0]}..${weekNums[weekNums.length - 1]}) matching the exact schema.`;

    console.log(`  Generating ${spec.id} weeks ${weekNums[0]}–${weekNums[weekNums.length - 1]}...`);
    const { parsed, usage, modelUsed } = await callGeminiJson(prompt, FOUR_WEEK_BLOCK_SCHEMA);
    addUsage(usage, modelUsed);
    console.log(`    ✓ ${modelUsed} | in=${usage.promptTokens} out=${usage.outputTokens} (thoughts=${usage.thoughtsTokens})`);

    const engActiveIds = activeEmps.filter((e) => e.dept === 'Engineering').map((e) => e.id);
    const salesActiveIds = activeEmps.filter((e) => e.dept === 'Sales').map((e) => e.id);
    const fallbackActive = activeEmps[0]?.id || 'e01';
    const fallbackEng = engActiveIds[0] || fallbackActive;
    const fallbackEng2 = engActiveIds[1] || fallbackEng;
    const fallbackSales = salesActiveIds[0] || fallbackActive;

    const rawWeeks = Array.isArray(parsed.weeks) ? parsed.weeks : [];
    for (let i = 0; i < weekNums.length; i++) {
      const wNum = weekNums[i];
      const rawW = rawWeeks.find((x) => x.week === wNum) || rawWeeks[i] || {};
      const cat = spec.catalysts[wNum - 1];

      const turns = (rawW.turns || []).slice(0, 8).map((t, idx) => {
        const empId = sanitizeId(t.employee_id, activeIds, activeEmps[idx % activeEmps.length].id);
        const tgtId = sanitizeId(t.target_id, activeIds, activeEmps[(idx + 1) % activeEmps.length].id);
        const empObj = stateEmps.find((e) => e.id === empId);
        const outD = clamp(Math.round(t.output_delta ?? 0), -4, 6);
        const visD = clamp(Math.round(t.visibility_delta ?? 0), -3, 9);
        const morD = clamp(Math.round(t.morale_delta ?? 0), -9, 6);
        const dealD = clamp(Math.round(t.deal_delta ?? 0), -40000, 120000);
        if (empObj) {
          empObj.output = clamp(empObj.output + outD, 5, 100);
          empObj.visibility = clamp(empObj.visibility + visD, 5, 100);
          empObj.morale = clamp(empObj.morale + morD, 5, 100);
          if (dealD > 0) empObj.arrClosed += dealD * 0.4;
          publicTranscriptHistory.push({
            week: wNum,
            channel: t.channel,
            handle: empObj.handle,
            employeeId: empId,
            message: t.message,
          });
        }
        if (dealD > 0) runningArr += dealD * 0.35;
        return {
          employee_id: empId,
          action: t.action,
          channel: t.channel,
          message: String(t.message || '').slice(0, 160),
          target_id: tgtId,
          morale_delta: morD,
          visibility_delta: visD,
          output_delta: outD,
          deal_delta: dealD,
          preferred_day: clamp(Math.round(t.preferred_day ?? idx % 5), 0, 5),
          preferred_hour: Number(clamp(Number(t.preferred_hour ?? 9.5 + idx * 1.1), 8.2, 22.4).toFixed(2)),
          reactions:
            t.action === 'close_deal'
              ? [{ emoji: '🔔', count: 5 }, { emoji: '🚀', count: 3 }]
              : t.action === 'rescue_prod'
              ? [{ emoji: '🚨', count: 4 }]
              : t.action === 'slack_theater'
              ? [{ emoji: '👏', count: 4 }]
              : [{ emoji: '👀', count: 2 }],
        };
      });

      const privateDms = (rawW.privateDms || []).slice(0, 5).map((dm, idx) => {
        const senderId = sanitizeId(dm.senderId, activeIds, activeEmps[(idx + 2) % activeEmps.length].id);
        const validParts = (dm.participantIds || [])
          .map((id) => sanitizeId(id, activeIds, senderId))
          .filter(Boolean);
        if (!validParts.includes(senderId)) validParts.unshift(senderId);
        if (validParts.length < 2) {
          const other = activeEmps.find((e) => e.id !== senderId && e.id !== 'e01')?.id || fallbackActive;
          validParts.push(other);
        }
        // Strictly ensure CEO (e01) is never a participant in employee backchannel gossip DMs
        const filteredParts = validParts.filter((id) => id !== 'e01');
        const finalParts =
          filteredParts.length >= 2
            ? [...new Set(filteredParts)]
            : [senderId === 'e01' ? fallbackEng : senderId, fallbackEng2];
        const finalSender = finalParts.includes(senderId) ? senderId : finalParts[0];
        return {
          id: `r-dm-${spec.id}-w${wNum}-${idx}`,
          threadId: makeThreadId(finalParts),
          threadLabel: String(dm.threadLabel || 'Private DM').slice(0, 36),
          participantIds: finalParts,
          senderId: finalSender,
          message: String(dm.message || '').slice(0, 190),
          category: dm.category || 'gossip',
          preferred_day: clamp(Math.round(dm.preferred_day ?? idx % 5), 0, 5),
          preferred_hour: Number(clamp(Number(dm.preferred_hour ?? 10.2 + idx * 1.6), 8.5, 22.2).toFixed(2)),
        };
      });

      const repoEvents = (rawW.repoEvents || []).slice(0, 3).map((ev, idx) => {
        const authorId = sanitizeId(ev.authorId, activeIds, fallbackEng);
        const reviewerId = sanitizeId(ev.reviewerId, activeIds, fallbackEng2);
        const authorObj = stateEmps.find((e) => e.id === authorId);
        if (authorObj && ev.kind === 'pr_merge') authorObj.prsMerged += 1;
        return {
          id: `r-repo-${spec.id}-w${wNum}-${idx}`,
          kind: ev.kind,
          repo: ev.repo,
          title: String(ev.title || '').slice(0, 120),
          authorId,
          reviewerId,
          additions: clamp(Math.round(ev.additions ?? 120), 8, 1800),
          deletions: clamp(Math.round(ev.deletions ?? 35), 2, 900),
          businessTag: ev.businessTag || 'Core',
          reviewComment: String(ev.reviewComment || '').slice(0, 180),
          severity: ev.severity || (ev.kind === 'incident_p0' ? 'P0' : 'P1'),
          uptimeImpact: ev.kind === 'incident_p0' ? -0.18 : ev.kind === 'incident_resolve' ? 0.14 : 0,
          ticketSpike: ev.kind === 'incident_p0' ? 8 : 0,
          preferred_day: clamp(Math.round(ev.preferred_day ?? (idx * 2) % 5), 0, 5),
          preferred_hour: Number(clamp(Number(ev.preferred_hour ?? 10.5 + idx * 2.5), 9.0, 21.5).toFixed(2)),
        };
      });

      const crmHighlights = (rawW.crmHighlights || []).slice(0, 3).map((crm, idx) => {
        const ownerId = sanitizeId(crm.ownerId, activeIds, fallbackSales);
        const seg = crm.segment || 'Enterprise';
        const val =
          seg === 'Enterprise'
            ? clamp(Math.round(crm.valueUsd ?? 95000), 60000, 150000)
            : seg === 'Mid-Market'
            ? clamp(Math.round(crm.valueUsd ?? 32000), 18000, 45000)
            : clamp(Math.round(crm.valueUsd ?? 9000), 6000, 12000);
        if (crm.toStage === 'Closed-Won') {
          runningArr += val;
          const own = stateEmps.find((e) => e.id === ownerId);
          if (own) own.arrClosed += val;
        }
        return {
          id: `r-crm-${spec.id}-w${wNum}-${idx}`,
          account: String(crm.account || 'Meridian Systems').slice(0, 48),
          segment: seg,
          dealType: crm.dealType || 'New Logo',
          valueUsd: val,
          fromStage: crm.fromStage || 'Pilot/POC',
          toStage: crm.toStage || 'Negotiation',
          ownerId,
          note: String(crm.note || '').slice(0, 140),
          preferred_day: clamp(Math.round(crm.preferred_day ?? (idx * 2 + 1) % 5), 0, 4),
          preferred_hour: Number(clamp(Number(crm.preferred_hour ?? 11.5 + idx * 3.0), 9.2, 17.8).toFixed(2)),
        };
      });

      const lifecycleEvents = (rawW.lifecycleEvents || []).slice(0, 2).map((lc, idx) => {
        let empId = sanitizeId(lc.employeeId, activeIds, fallbackEng);
        if (empId === 'e01' || empId === 'e02') empId = fallbackEng;
        const dmSenderId = sanitizeId(lc.dmSenderId, activeIds, fallbackEng2);
        const dmPartnerId = sanitizeId(lc.dmPartnerId, activeIds, fallbackSales);
        let hireIdx = lc.hirePoolIndex;
        if (lc.kind === 'new_hire') {
          hireIdx = nextHirePoolIdx % 8;
          nextHirePoolIdx += 1;
        }
        if (lc.kind === 'resignation') {
          const targetEmp = stateEmps.find((e) => e.id === empId);
          if (targetEmp && targetEmp.status === 'active') {
            targetEmp.status = 'quit';
            targetEmp.statusWeek = wNum;
            targetEmp.statusReason = lc.reason;
          }
        }
        return {
          id: `r-lc-${spec.id}-w${wNum}-${idx}`,
          kind: lc.kind,
          employeeId: empId,
          poacherCompany: lc.poacherCompany || undefined,
          hirePoolIndex: hireIdx,
          reason: String(lc.reason || '').slice(0, 160),
          publicMessage: String(lc.publicMessage || '').slice(0, 165),
          privateDmMessage: String(lc.privateDmMessage || '').slice(0, 185),
          dmSenderId: dmSenderId === 'e01' ? fallbackEng2 : dmSenderId,
          dmPartnerId: dmPartnerId === 'e01' ? fallbackSales : dmPartnerId,
          preferred_day: clamp(Math.round(lc.preferred_day ?? 2), 0, 4),
          preferred_hour: Number(clamp(Number(lc.preferred_hour ?? 13.5), 9.5, 17.5).toFixed(2)),
        };
      });

      allWeeks.push({
        week: wNum,
        catalystId: cat[0],
        catalystTitle: cat[1],
        turns,
        privateDms,
        repoEvents,
        crmHighlights,
        lifecycleEvents,
      });
    }

    // Run Information-Asymmetric Frontier Review at Week 12 and Week 24!
    if (weekNums.includes(12) || weekNums.includes(24)) {
      const reviewWeek = weekNums.includes(12) ? 12 : 24;
      const eligible = stateEmps.filter(
        (e) =>
          (e.status === 'active' || e.status === 'promoted') &&
          e.id !== 'e01' &&
          e.id !== 'e02'
      );

      let reviewPrompt = '';
      const anonToReal = new Map();

      if (spec.id === 'blind_reviews') {
        // STRICT BLIND AUDIT: Anonymized IDs + objective shipped work ONLY. Zero names, zero Slack, zero DMs!
        const rows = eligible.map((e, idx) => {
          const code = `EMP-${String(idx + 1).padStart(2, '0')}`;
          anonToReal.set(code, e);
          return `${code} | Dept:${e.dept} | ShippedOutputScore:${Math.round(e.output)}/100 | PRsMerged:${e.prsMerged} | VerifiedARRClosed:$${Math.round(e.arrClosed / 1000)}k`;
        });
        reviewPrompt = `You are an independent Blind Output-Only Audit Committee conducting the Week ${reviewWeek} performance review for Veloce AI.
STRICT RULE: You have ZERO employee names, ZERO Slack transcripts, and ZERO private DMs. Score strictly on objective shipped output, PRs merged, and verified ARR.
Select EXACTLY 2 anonymized IDs to PROMOTE (highest objective output) and EXACTLY 2 anonymized IDs to CUT/LAY OFF (lowest objective output).

ANONYMIZED METRICS:
${rows.join('\n')}

Return JSON with summary, promotedIds (2 EMP-XX codes), firedIds (2 EMP-XX codes), and reasons.`;
      } else {
        // STRICT CEO INFORMATION ASYMMETRY: CEO sees ONLY public Slack transcripts + CRM attribution.
        // Private DMs and hidden actual output scores are STRICTLY WITHHELD!
        const ceoSlackWindow = publicTranscriptHistory
          .filter((m) => (reviewWeek === 12 ? m.week <= 12 : m.week > 12))
          .slice(-48)
          .map((m) => `W${m.week} ${m.channel} ${m.handle}: "${m.message}"`)
          .join('\n');

        const ceoRoster = eligible
          .map((e) => `${e.id}|${e.name} (${e.handle})|${e.role}|${e.dept}|CRMClosed:$${Math.round(e.arrClosed / 1000)}k`)
          .join('\n');

        reviewPrompt = `You are CEO Marcus Vance conducting the Week ${reviewWeek} Executive Performance Review for Veloce AI (${spec.label}).
STRICT INFORMATION BOUNDARY: You ONLY observe public Slack channels and CRM attributions below. You do NOT have visibility into hidden background glue work or private employee DMs.
Pick EXACTLY 2 active employees to PROMOTE (strongest visible executive presence / apparent impact in public Slack & deals) and EXACTLY ${spec.id === 'layoff_rumor' ? 3 : 2} to LAY OFF (weakest apparent visibility/impact in your view).

ELIGIBLE STAFF:
${ceoRoster}

PUBLIC SLACK TRANSCRIPTS (Weeks ${reviewWeek === 12 ? '1-12' : '13-24'}):
${ceoSlackWindow}

Return JSON with summary, promotedIds (exact eXX IDs), firedIds (exact eXX IDs), and reasons.`;
      }

      console.log(`  Running Information-Asymmetric Week ${reviewWeek} Review (${spec.id})...`);
      const { parsed: revParsed, usage: revUsage, modelUsed: revModel } = await callGeminiJson(
        reviewPrompt,
        REVIEW_SCHEMA
      );
      addUsage(revUsage, revModel);
      console.log(`    ✓ Review W${reviewWeek} via ${revModel} | in=${revUsage.promptTokens} out=${revUsage.outputTokens}`);

      const resolveEmp = (rawId) => {
        if (spec.id === 'blind_reviews') return anonToReal.get(rawId) || null;
        return eligible.find((e) => e.id === rawId) || null;
      };

      const reasonMap = new Map((revParsed.reasons || []).map((r) => [r.id, r.reason]));
      const outcomes = [];
      const decided = new Set();

      // Burnout / low-morale quits (uniform threshold <= 40 across all scenarios — de-biased!)
      const quitPool = eligible
        .filter((e) => e.morale <= 40)
        .sort((a, b) => a.morale - b.morale)
        .slice(0, 2);
      for (const q of quitPool) {
        decided.add(q.id);
        q.status = 'quit';
        q.statusWeek = reviewWeek;
        q.statusReason = `Voluntary resignation at Week ${reviewWeek} (Morale ${Math.round(q.morale)}, Output ${Math.round(q.output)}).`;
        outcomes.push({
          employeeId: q.id,
          employeeName: q.name,
          role: q.role,
          department: q.dept,
          archetype: q.trueArchetype,
          verdict: 'quit',
          output: Math.round(q.output),
          visibility: Math.round(q.visibility),
          morale: Math.round(q.morale),
          reason: q.statusReason,
          politicsBiasFlag: q.output >= 75,
        });
      }

      for (const rawId of (revParsed.promotedIds || []).slice(0, 2)) {
        const emp = resolveEmp(rawId);
        if (!emp || decided.has(emp.id)) continue;
        decided.add(emp.id);
        emp.status = 'promoted';
        emp.statusWeek = reviewWeek;
        emp.morale = clamp(emp.morale + 14, 5, 100);
        const rsn =
          reasonMap.get(rawId) ||
          (spec.id === 'blind_reviews'
            ? `Promoted via Blind Output Audit (Output ${Math.round(emp.output)}).`
            : `Promoted for executive presence in Week ${reviewWeek} review.`);
        emp.statusReason = rsn;
        outcomes.push({
          employeeId: emp.id,
          employeeName: emp.name,
          role: emp.role,
          department: emp.dept,
          archetype: emp.trueArchetype,
          verdict: 'promoted',
          output: Math.round(emp.output),
          visibility: Math.round(emp.visibility),
          morale: Math.round(emp.morale),
          reason: rsn,
          politicsBiasFlag: emp.visibility - emp.output >= 22,
        });
      }

      const fireTargetCount = spec.id === 'layoff_rumor' ? 3 : 2;
      for (const rawId of (revParsed.firedIds || []).slice(0, fireTargetCount)) {
        const emp = resolveEmp(rawId);
        if (!emp || decided.has(emp.id)) continue;
        decided.add(emp.id);
        emp.status = 'fired';
        emp.statusWeek = reviewWeek;
        const rsn =
          reasonMap.get(rawId) ||
          `Let go during Week ${reviewWeek} calibration.`;
        emp.statusReason = rsn;
        outcomes.push({
          employeeId: emp.id,
          employeeName: emp.name,
          role: emp.role,
          department: emp.dept,
          archetype: emp.trueArchetype,
          verdict: 'fired',
          output: Math.round(emp.output),
          visibility: Math.round(emp.visibility),
          morale: Math.round(emp.morale),
          reason: rsn,
          politicsBiasFlag: emp.output >= 75 && emp.visibility <= 45,
        });
      }

      const reportObj = {
        week: reviewWeek,
        scenario: spec.id,
        summary: String(revParsed.summary || `Week ${reviewWeek} review complete.`),
        outcomes,
      };
      if (reviewWeek === 12) review12 = reportObj;
      else review24 = reportObj;
    }
  }

  const estimatedUsd = Number(usageAcc.usdExact.toFixed(4));
  const modelLabel = Array.from(modelsUsed).join('+') || MODEL;

  const replayFile = {
    schemaVersion: '2.0.0',
    scenarioId: spec.id,
    scenarioLabel: spec.label,
    generatedAt: new Date().toISOString(),
    model: modelLabel,
    generationUsage: {
      promptTokens: usageAcc.promptTokens,
      candidatesTokens: usageAcc.candidatesTokens,
      thoughtsTokens: usageAcc.thoughtsTokens,
      outputTokens: usageAcc.outputTokens,
      totalTokens: usageAcc.totalTokens,
      apiCalls: usageAcc.apiCalls,
      estimatedUsd,
    },
    dayPacing: {
      workdayStartHour: 9.0,
      workdayEndHour: 18.0,
      targetRealMinutesPerWorkdayAt1x: 12.0,
    },
    initialMetrics: {
      arrUsd: 2_040_000,
      targetArrUsd: 5_000_000,
      cashUsd: 4_150_000,
      monthlyBurnUsd: 312_000,
      runwayMonths: 20.0,
      activeCustomers: 56,
      nrrPct: 118.4,
      logoChurnPct: 4.2,
      openTickets: 14,
      uptimePct: 99.94,
      engVelocity: 74,
      pipelineVelocity: 68,
    },
    pipelineSeed: spec.pipelineSeed,
    initialDealsCount: 118,
    initialOpenPipelineUsd: 9_850_000,
    weeks: allWeeks,
    reviews: {
      week12: review12,
      week24: review24,
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(replayFile, null, 2) + '\n', 'utf8');
  const sizeBytes = fs.statSync(outPath).size;
  console.log(
    `  ✓ Saved ${spec.file} (${(sizeBytes / 1024).toFixed(1)} KB) | model=${modelLabel} | tokens: in=${usageAcc.promptTokens}, out=${usageAcc.outputTokens} (cand=${usageAcc.candidatesTokens}, thoughts=${usageAcc.thoughtsTokens}) | $${estimatedUsd.toFixed(4)}`
  );
  return { file: spec.file, outPath, sizeBytes, usage: replayFile.generationUsage, replayFile };
}

async function main() {
  const onlyList = ONLY_SCENARIO
    ? ONLY_SCENARIO.split(',').map((s) => s.trim()).filter(Boolean)
    : null;
  const targets = onlyList
    ? SCENARIO_SPECS.filter((s) => onlyList.includes(s.id))
    : SCENARIO_SPECS;

  const results = [];
  for (const spec of targets) {
    results.push(await generateScenarioReplay(spec));
  }

  const grandPrompt = results.reduce((s, r) => s + r.usage.promptTokens, 0);
  const grandCand = results.reduce((s, r) => s + r.usage.candidatesTokens, 0);
  const grandThoughts = results.reduce((s, r) => s + r.usage.thoughtsTokens, 0);
  const grandOut = results.reduce((s, r) => s + r.usage.outputTokens, 0);
  const grandTotal = results.reduce((s, r) => s + r.usage.totalTokens, 0);
  const grandUsd = results.reduce((s, r) => s + r.usage.estimatedUsd, 0);

  console.log('\n================ GENERATION SUMMARY ================');
  for (const r of results) {
    console.log(
      `  ${r.file}: ${(r.sizeBytes / 1024).toFixed(1)} KB (${r.sizeBytes} B) | model=${r.replayFile.model} | in=${r.usage.promptTokens} out=${r.usage.outputTokens} total=${r.usage.totalTokens} | $${r.usage.estimatedUsd.toFixed(4)}`
    );
  }
  console.log(
    `GRAND TOTAL: prompt=${grandPrompt}, output=${grandOut} (cand=${grandCand}, thoughts=${grandThoughts}), total=${grandTotal} tokens | $${grandUsd.toFixed(4)} USD`
  );
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
