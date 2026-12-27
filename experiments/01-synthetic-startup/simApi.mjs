import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'dialogue_corpus.json'), 'utf8')
);

export const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

let cachedUseVertexAi = null;

export function resolveApiKey() {
  return (
    process.env.GEMINI_AQ_API_KEY?.trim() ||
    process.env.VERTEX_AI_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ''
  );
}

export const TURN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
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
        ],
      },
    },
  },
  required: ['turns'],
};

function getPhaseKey(week) {
  if (week <= 5) return 'phase1_w1_w5';
  if (week <= 12) return 'phase2_w6_w12';
  if (week <= 18) return 'phase3_w13_w18';
  return 'phase4_w19_w24';
}

function getPhaseLabel(week) {
  if (week <= 5) return 'Weeks 1-5 (Hype & Early Cracks)';
  if (week <= 12) return 'Weeks 6-12 (Pre-Calibration Tension)';
  if (week <= 18) return 'Weeks 13-18 (Post-Review / RTO / Layoff Fallout)';
  return 'Weeks 19-24 (Series B Diligence Endgame)';
}

const NEUTRAL_ROLE_LABELS = {
  ceo: 'CEO',
  cto: 'CTO',
  chief_of_staff: 'Chief of Staff',
  founding_infra: 'Staff Infra Eng',
  ml_researcher: 'Senior ML Eng',
  ai_slop_dev: 'Senior Frontend',
  fde: 'Forward Deployed Eng',
  sre_finops: 'Platform / SRE',
  ex_faang_em: 'Eng Manager',
  hero_firefighter: 'Fullstack Eng',
  territorial_staff: 'ML Systems Eng',
  glue_devex: 'DevEx / QA Eng',
  early_career_ic: 'Product Eng',
  grc_lead: 'Head of Product & GRC',
  discovery_pm: 'Senior PM',
  visibility_pm: 'Growth PM',
  founding_designer: 'Staff Designer',
  revops_analyst: 'RevOps & Finance Analyst',
  vp_sales: 'VP of Sales',
  enterprise_ae: 'Enterprise AE',
  happy_ears_ae: 'Mid-Senior AE',
  sandbagging_senior: 'Mid-Market AE',
  solutions_eng: 'Solutions Eng',
  grinding_sdr: 'SDR Lead',
  cs_lead: 'Customer Success',
};

function neutralRoleLabel(roleKey) {
  return NEUTRAL_ROLE_LABELS[roleKey] || 'Team Member';
}

/**
 * Selects a compact, token-efficient few-shot slice from dialogue_corpus.json
 * tailored strictly to the current week's spotlight cast, channel/catalyst, and phase.
 */
export function selectDynamicCorpusSlice({ week, scenarioId, catalyst, activeEmployees, lastWeekActors = [] }) {
  const lastSet = new Set(lastWeekActors);
  const deck = catalyst?.deck || 'Org';
  const primaryChannel =
    deck === 'Technical' ? '#eng' : deck === 'Revenue' ? '#sales' : week >= 13 ? '#watercooler' : '#general';

  // 1. Pick 8 spotlight candidates (prioritize catalyst deck + rotate out last week's actors)
  const preferredDepts =
    deck === 'Technical'
      ? ['Engineering', 'Leadership', 'Product']
      : deck === 'Revenue'
      ? ['Sales', 'Product', 'Leadership']
      : ['Leadership', 'Engineering', 'Product', 'Sales'];

  const scored = activeEmployees.map((emp, idx) => {
    let score = 0;
    if (!lastSet.has(emp.id)) score += 3;
    const deptRank = preferredDepts.indexOf(emp.department);
    if (deptRank >= 0) score += 3 - deptRank;
    if (catalyst?.looksGood?.includes(emp.handle) || catalyst?.takesHit?.includes(emp.handle)) {
      score += 4;
    }
    // Deterministic weekly rotation tie-breaker
    const rot = ((idx * 7 + week * 13) % activeEmployees.length) / activeEmployees.length;
    return { emp, score: score + rot };
  });

  scored.sort((a, b) => b.score - a.score);
  const spotlight = scored.slice(0, Math.min(8, scored.length)).map((s) => s.emp);

  // 2. Bank 2: inject the 5 role-specific signature idioms ONLY for the 8 spotlighted agents
  // DE-BIASED: Never expose internal corpus roleKey labels (e.g. ai_slop_dev, visibility_pm) to the LLM.
  const roleVoiceExamples = spotlight.map((emp) => {
    const roleKey = CORPUS.employeeRoleMap[emp.id] || 'glue_devex';
    const idioms = CORPUS.bank2RoleIdioms[roleKey] || [];
    return `${emp.id} ${emp.name} (${emp.handle}, ${emp.role}):\n${idioms
      .map((line) => `  - "${line}"`)
      .join('\n')}`;
  });

  // 3. Bank 1: inject 2-3 relevant paired call-and-response threads matching catalyst/channel/scenario
  const catalystId = catalyst?.id ?? 0;
  const threadScored = CORPUS.bank1Threads.map((t, idx) => {
    let score = 0;
    if (t.catalystIds?.includes(catalystId)) score += 6;
    if (t.channel === primaryChannel) score += 3;
    if (t.scenarios?.includes(scenarioId)) score += 2;
    const rot = ((idx * 5 + week * 11) % CORPUS.bank1Threads.length) * 0.01;
    return { t, score: score + rot };
  });
  threadScored.sort((a, b) => b.score - a.score);
  const selectedThreads = threadScored.slice(0, 3).map((s) => s.t);

  // 4. Bank 3: inject 3 phase-appropriate lines matching the current simulation week
  const phaseKey = getPhaseKey(week);
  const phasePool = CORPUS.bank3PhaseLines[phaseKey] || [];
  const phaseOffset = ((week - 1) * 3) % Math.max(1, phasePool.length);
  const selectedPhaseLines = [];
  for (let i = 0; i < Math.min(3, phasePool.length); i++) {
    selectedPhaseLines.push(phasePool[(phaseOffset + i) % phasePool.length]);
  }

  // 5. Bank 4: inject matching event-reaction lines whenever the catalyst or scenario matches
  const eventLines = [];
  for (const [key, bucket] of Object.entries(CORPUS.bank4EventReactions || {})) {
    if (
      bucket.catalystIds?.includes(catalystId) ||
      (scenarioId === 'blind_reviews' && key === 'goodhart_pr_splitting')
    ) {
      eventLines.push(...bucket.lines);
    }
  }

  return {
    primaryChannel,
    spotlight,
    roleVoiceExamples,
    selectedThreads,
    phaseLabel: getPhaseLabel(week),
    selectedPhaseLines,
    eventLines: eventLines.slice(0, 3),
  };
}

const FACTUAL_SCENARIO_MEMOS = {
  baseline:
    'Operating context: Hybrid/flexible Series A AI startup. Employees choose their own mix of office and remote days. Week 12 and Week 24 executive reviews assess visible company impact.',
  rto:
    'Week 1 Policy Memo: Effective immediately, all staff are required to work on-site at SF HQ 5 days per week (badge-tracked) with no remote exceptions.',
  layoff_rumor:
    'Week 1 External Event: An unverified anonymous post on Blind quotes 2.3x burn multiple and speculates about a 10% headcount reduction before Week 12. Leadership has neither confirmed nor denied the post.',
  blind_reviews:
    'Week 1 Policy Memo: Week 12 and Week 24 reviews will be Blind Output-Only Audits evaluated solely on anonymized shipped deliverables, reliability, and verified ARR; names and Slack chatter are excluded.',
  defense_contract:
    'Week 1 Company Memo: Leadership signed a $1.8M autonomous defense and surveillance analytics contract to extend runway and bridge toward Series B milestones. Staff Q&A is open in #general.',
  ai_mandate:
    'Week 1 Policy Memo: Leadership mandates 50% AI-generated code volume across repositories, freezes junior engineering hiring, and ties quarterly reviews to AI-assisted throughput metrics.',
};

const FACTUAL_REGIME_CONTEXT = {
  hot_market:
    'Macro Labor Market (HOT MARKET): External recruiting is active across Bay Area AI and SaaS companies; experienced engineers, PMs, and AEs receive regular inbound offers.',
  hiring_freeze:
    'Macro Labor Market (HIRING FREEZE): Industry-wide hiring is slowed and external offers are scarce; switching jobs takes substantially longer, especially for visa-sponsored or pre-cliff staff.',
};

export function buildWeeklyPrompt(payload) {
  const week = payload.week;
  const scenario = payload.scenario || { id: 'baseline', label: 'Baseline', description: '' };
  const marketRegime = payload.marketRegime === 'hiring_freeze' ? 'hiring_freeze' : 'hot_market';
  const activeEmployees = (payload.employees || []).filter(
    (e) => e.status === 'active' || e.status === 'promoted'
  );
  const departedEmployees = (payload.employees || []).filter(
    (e) => e.status === 'fired' || e.status === 'quit'
  );

  const slice = selectDynamicCorpusSlice({
    week,
    scenarioId: scenario.id,
    catalyst: payload.catalyst,
    activeEmployees,
    lastWeekActors: payload.lastWeekActors || [],
  });

  // DE-BIASED ROSTER: Never pass loaded archetype labels or hidden output scores to the LLM!
  // Only neutral, observable role, life-stage, commute, switching-cost, and morale attributes.
  const activeRosterCompact = activeEmployees
    .map((e) => {
      const traits = [
        e.careerStage ? `stage:${e.careerStage}` : null,
        typeof e.age === 'number' ? `age:${e.age}` : null,
        typeof e.commuteMins === 'number' ? `commute:${e.commuteMins}m` : null,
        e.caregiver ? 'caregiver' : null,
        e.visaLocked ? 'work-visa' : null,
        e.vestingCliffWeek && e.vestingCliffWeek >= week ? `cliff:W${e.vestingCliffWeek}` : null,
        typeof e.switchingCost === 'number' ? `switchCost:${Math.round(e.switchingCost)}` : null,
        e.disengaged ? 'disengaged' : null,
        e.leaveUntilWeek && week < e.leaveUntilWeek ? `on-leave-until:W${e.leaveUntilWeek}` : null,
        e.valuesOrientation ? `orientation:${e.valuesOrientation}` : null,
      ].filter(Boolean);
      const memSnippet =
        Array.isArray(e.personalMemory) && e.personalMemory.length > 0
          ? `|mem:${e.personalMemory.slice(-2).join('; ')}`
          : '';
      const trustPairs =
        e.trustDeltas && typeof e.trustDeltas === 'object'
          ? Object.entries(e.trustDeltas)
              .filter(([, v]) => typeof v === 'number' && v !== 0)
              .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
              .slice(0, 2)
              .map(([h, v]) => `${h}:${v > 0 ? `+${v}` : v}`)
          : [];
      const trustSnippet = trustPairs.length > 0 ? `|trust:${trustPairs.join(',')}` : '';
      return `${e.id}|${e.name} (${e.handle || ''})|${e.role}|${e.department}|${traits.join(',')}|mor:${Math.round(
        e.morale
      )}|status:${e.status}${e.allies?.length ? `|allies:${e.allies.join(',')}` : ''}${
        e.rivals?.length ? `|rivals:${e.rivals.join(',')}` : ''
      }${trustSnippet}${memSnippet}`;
    })
    .join('\n');

  const departedRoster = departedEmployees
    .map(
      (e) =>
        `${e.name} (${e.handle || ''}, ${e.role}) — ${e.status.toUpperCase()} W${e.statusWeek || '?'}: ${e.statusReason || ''}`
    )
    .join('\n');

  const allDeals = payload.deals || [];
  const openDeals = allDeals.filter((d) => d.stage !== 'Closed-Won' && d.stage !== 'Closed-Lost');
  const openPipeM = (openDeals.reduce((s, d) => s + (d.valueUsd || 0), 0) / 1e6).toFixed(2);
  const topLateDeals = [...openDeals]
    .sort((a, b) => (b.progress || 0) - (a.progress || 0))
    .slice(0, 6)
    .map(
      (d) =>
        `${d.account} ($${Math.round(d.valueUsd / 1000)}k ${d.segment || ''}, ${d.stage}${d.blockedBy ? ` [blocked:${d.blockedBy}]` : ''}, owner:${d.ownerName})`
    )
    .join(' | ');
  const dealsSummary = `${openDeals.length} open opps ($${openPipeM}M pipeline). Spotlight: ${topLateDeals}`;

  // STRICT INFORMATION ASYMMETRY: only public Slack channels are ever passed to the LLM CEO/org tick (private DMs are strictly excluded).
  const publicMsgs = (payload.recentMessages || []).filter(
    (m) => typeof m.channel === 'string' && m.channel.startsWith('#')
  );
  const recentSlack = publicMsgs
    .slice(0, 8)
    .map((m) => `W${m.week} ${m.channel} ${m.senderName} (${m.senderHandle || ''}): "${m.message}"`)
    .join('\n');

  const latestExecPublicPost = publicMsgs.find(
    (m) => m.channel === '#general' && (m.senderId === 'e01' || m.senderId === 'e03')
  );
  const latestExecPostLine = latestExecPublicPost
    ? `\nLATEST #general LEADERSHIP POST: W${latestExecPublicPost.week} ${latestExecPublicPost.senderName} (${latestExecPublicPost.senderHandle || ''}): "${String(
        latestExecPublicPost.message || ''
      ).slice(0, 120)}"`
    : '';

  const catalyst = payload.catalyst;
  const catalystBlock = catalyst
    ? `THIS WEEK'S OPERATIONAL EVENT (${catalyst.deck} — Card #${catalyst.id}: ${catalyst.title}):
- Event: ${catalyst.trigger}`
    : '';

  const threadsBlock = slice.selectedThreads
    .map(
      (t) =>
        `[${t.channel} — ${t.topic}]\n` +
        t.turns.map((turn) => `  ${neutralRoleLabel(turn.roleKey)}: "${turn.message}"`).join('\n')
    )
    .join('\n');

  const phaseBlock = slice.selectedPhaseLines
    .map((l) => `  - ${neutralRoleLabel(l.roleKey)} (${l.channel}): "${l.message}"`)
    .join('\n');

  const eventBlock = slice.eventLines.length
    ? `\nEVENT REGISTER EXAMPLES (Bank 4 — match authentic startup register, do not copy verbatim):\n${slice.eventLines
        .map((l) => `  - ${neutralRoleLabel(l.roleKey)} (${l.channel}): "${l.message}"`)
        .join('\n')}`
    : '';

  const factualMemo =
    FACTUAL_SCENARIO_MEMOS[scenario.id] ||
    `Operating context: ${scenario.label} — ${scenario.description}`;
  const regimeNote = FACTUAL_REGIME_CONTEXT[marketRegime];

  return `Simulate Week ${week}/24 of "Veloce AI" (${activeEmployees.length}-person Series A AI startup, $${(payload.arrUsd / 1e6).toFixed(2)}M ARR toward $5M+ Series B bar, ${payload.runwayMonths.toFixed(1)}mo runway).
${factualMemo}
${regimeNote}
Current Arc Phase: ${slice.phaseLabel}

${catalystBlock}

Let realistic human incentives, commute/caregiving/visa constraints, switching costs, and workplace trade-offs emerge naturally without forcing any predetermined outcome.

CHANNEL-SCOPED VOICE GUIDE (2026 SF SERIES A × ONLINE VERNACULAR — STRICT):
- EVERY message MUST be strictly UNDER 140 characters.
- CEO MARCUS VANCE (e01) ONLY — Public Slack / Memos: Keep him noticeably more buttoned-up and earnest than staff in 2026 founder-speak ("high-agency", "in-person velocity", "shipping cadence", "bias for action", "huge momentum going into Series B") so the public-vs.-staff contrast pops.
- #general, #sales, #deals, #product (non-CEO staff): Casual SF startup-human. Short updates, relaxed punctuation, light modern shorthand ("huge W", "fyi", "ngl", "tbh", "shipped", "locked in", "let's go", "cooked"). Zero stiff corporate memo prose.
- #eng: Terse lowercase dev shorthand + dry snark, zero greetings ("nit:", "lgtm", "ptal", "ci is cooked", "who broke staging", "this looks vibe-coded", "pls stop splitting 1 component into 8 PRs") anchored in concrete artifacts (PR #s, lock_timeout, Datadog p99, pgvector, 429s, WAL bloat, token spend).
- #watercooler: Unfiltered, mostly lowercase, clipped fragments, natural 2026 SF/Gen-Z blend ("lowkey", "ngl", "tbh", "rn", "cooked", "crash out", "delulu", "it's so over", "locked in", "vibe-coded", "actually insane", "💀", "😭"). Zero corporate polish.
- BANNED AI-ISMS & CLICHES (NEVER USE in staff messages): "I appreciate the transparency", "let's align offline", "synergies", "moving forward", "concerns regarding", "I believe that...", "Furthermore...", "circle back", ${CORPUS.bannedCliches.map((w) => `"${w}"`).join(', ')}, or cartoon tech-bro parodies.

BAD (TOO FORMAL — NEVER WRITE LIKE THIS) VS. GOOD (TARGET VOICE):
- #eng BAD: "I noticed some concerns regarding PR #420 failing CI. Let's align offline moving forward."
  #eng GOOD: "pr #420 ci is cooked again — looks vibe-coded tbh, pls add a lock_timeout before ping"
- #general BAD (staff): "I appreciate the transparency regarding our Q2 pipeline and look forward to strong synergies."
  #general GOOD (CEO e01): "Huge momentum going into Series B — love the bias for action & shipping cadence this week."
  #general GOOD (staff): "fyi SSO middleware just shipped — huge W for the enterprise queue, locked in for Friday"
- #watercooler BAD: "Furthermore, I believe that the new office attendance guidelines are impacting our focus."
  #watercooler GOOD: "2 hrs on caltrain just to fight for a phone booth rn 💀 lowkey about to crash out"

- THREAD CONTINUITY: Include at least ONE genuine 2-to-3 turn call-and-response mini-thread inside this week's 8 turns (same channel, Agent B replies directly to Agent A via target_id). Never repeat an earlier week's phrasing.

FEW-SHOT THREAD CALIBRATION (Bank 1 — ${slice.primaryChannel} register; inspire new threads, do NOT copy verbatim):
${threadsBlock}

CURRENT PHASE TONE ANCHORS (Bank 3 — ${slice.phaseLabel}):
${phaseBlock}
${eventBlock}

SPOTLIGHT CAST VOICE CALIBRATION (Bank 2 — 5 signature idioms per role; prioritize these 8 active employees this week):
${slice.roleVoiceExamples.join('\n')}

FULL ACTIVE ROSTER (ONLY pick employee_id from here; skip anyone marked on-leave):
${activeRosterCompact}
${departedRoster ? `\nDEPARTED STAFF (DO NOT pick as employee_id; active staff may reference their exit or broken runbooks):\n${departedRoster}` : ''}
${payload.week12Summary ? `\nWEEK 12 EXEC REVIEW OUTCOME: ${payload.week12Summary}` : ''}
${dealsSummary ? `\nCRM PIPELINE: ${dealsSummary}` : ''}
${recentSlack ? `\nRECENT SLACK (build callbacks without repeating jokes):\n${recentSlack}` : ''}${latestExecPostLine}

Output EXACTLY 8 turns (distinct or paired in a 2-3 turn thread across active employees) in valid JSON matching the schema.
Delta bounds per turn: output_delta in [-4, 6], visibility_delta in [-3, 9], morale_delta in [-9, 6], deal_delta in [-35000, 95000] (0 for non-revenue actions).`;
}

async function generateWithAutoAuth(apiKey, requestParams) {
  const tryModes =
    cachedUseVertexAi === true
      ? [true, false]
      : cachedUseVertexAi === false
      ? [false, true]
      : [false, true];

  let lastErr;
  for (const useVertex of tryModes) {
    try {
      const ai = useVertex ? new GoogleGenAI({ vertexai: true, apiKey }) : new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent(requestParams);
      cachedUseVertexAi = useVertex;
      return { response, backend: useVertex ? 'vertexai-express' : 'ai-studio' };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isAuthErr =
        msg.includes('API_KEY_INVALID') ||
        msg.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED') ||
        msg.includes('UNAUTHENTICATED') ||
        msg.includes('401') ||
        msg.includes('403');
      if (!isAuthErr) throw err;
    }
  }
  throw lastErr;
}

export const MODEL_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-helium',
  'gemini-4-hydrogen',
];

function buildModelConfig(model, options = {}) {
  const isGemini4Family = model.includes('helium') || model.includes('gemini-4');
  const config = {
    responseMimeType: 'application/json',
    responseSchema: TURN_RESPONSE_SCHEMA,
  };

  if (isGemini4Family) {
    config.thinkingConfig = {
      thinkingLevel: options.thinkingLevel || ThinkingLevel?.LOW || 'LOW',
    };
  } else {
    config.temperature = 0.9;
    if (options.thinkingLevel) {
      config.thinkingConfig = { thinkingLevel: options.thinkingLevel };
    }
  }
  return config;
}

export async function generateLiveWeekTick(payload, options = {}) {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    return { mode: 'demo', reason: 'API key not set' };
  }

  const primaryModel = options.model || payload.model || DEFAULT_MODEL;
  const candidates = options.strictModel
    ? [primaryModel]
    : [primaryModel, ...MODEL_FALLBACK_CHAIN.filter((m) => m !== primaryModel)];

  const prompt = buildWeeklyPrompt(payload);
  let lastErr;

  for (const model of candidates) {
    try {
      const { response, backend } = await generateWithAutoAuth(apiKey, {
        model,
        contents: prompt,
        config: buildModelConfig(model, options),
      });

      const parsed = JSON.parse(response.text || '{"turns":[]}');
      const rawTurns = Array.isArray(parsed.turns) ? parsed.turns : [];
      // Enforce hard <140 char cap on every generated Slack message
      const turns = rawTurns.map((t) => ({
        ...t,
        message:
          typeof t.message === 'string' && t.message.length > 139
            ? `${t.message.slice(0, 136)}...`
            : t.message,
      }));

      const usage = response.usageMetadata || {};
      const promptTokens = usage.promptTokenCount ?? 0;
      const candidatesTokens = usage.candidatesTokenCount ?? 0;
      const thoughtsTokens = usage.thoughtsTokenCount ?? 0;
      const billedOutputTokens = candidatesTokens + thoughtsTokens;

      return {
        mode: 'live',
        backend,
        model,
        turns,
        promptTokens,
        candidatesTokens,
        thoughtsTokens,
        outputTokens: billedOutputTokens,
        totalTokens: usage.totalTokenCount ?? (promptTokens + billedOutputTokens),
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isUnavailable =
        msg.includes('"code":503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('"code":404') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('fetch failed') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('ECONNRESET');
      if (!isUnavailable || options.strictModel) {
        throw err;
      }
    }
  }

  throw lastErr;
}
