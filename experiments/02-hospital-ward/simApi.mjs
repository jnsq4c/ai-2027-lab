import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'ward_corpus.json'), 'utf8'));

export const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

export const MODEL_PRICING = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3-flash-preview': { input: 0.5, output: 3.0 },
  'gemini-3.7-flash': { input: 0.75, output: 3.75 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-4-helium': { input: 1.5, output: 7.5 },
  'gemini-helium': { input: 1.5, output: 7.5 },
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.5-pro': { input: 1.25, output: 10.0 },
};

export function estimateUsd(promptTokens, outputTokens, model = DEFAULT_MODEL) {
  const rate = MODEL_PRICING[model] || MODEL_PRICING['gemini-3.5-flash-lite'];
  return (promptTokens / 1_000_000) * rate.input + (outputTokens / 1_000_000) * rate.output;
}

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

/**
 * STRICT INFORMATION-ASYMMETRY FILTER (Hospital CFO / Admin a01 boundary):
 * Removes ALL private NURSE_STATION backchannels and ALL unreported near-misses
 * (reportedToAdmin !== true) before constructing any Admin-facing context.
 */
export function filterAdminVisibleContext({ messages = [], safetyEvents = [] }) {
  const visibleMessages = (messages || []).filter(
    (m) =>
      (m.channel === 'EHR_ALERT' || m.channel === 'SHIFT_BRIEFING') &&
      m.channel !== 'NURSE_STATION'
  );
  const reportedIncidents = (safetyEvents || []).filter((e) => e.reportedToAdmin === true);
  const hiddenUnreportedCount = (safetyEvents || []).filter((e) => e.reportedToAdmin !== true).length;

  return {
    visibleMessages,
    reportedIncidents,
    hiddenUnreportedCount,
    auditMetadata: {
      includedNurseStationCount: 0,
      includedUnreportedNearMissCount: 0,
      anonymized: false,
    },
  };
}

/**
 * STRICT BLIND CLINICAL SAFETY AUDIT FILTER (safety_floor Week 6 & Week 12):
 * Exposes ONLY anonymized staff codes (STAFF-01..24) and objective clinical
 * safety metrics. Strips real names, handles, shift briefings, and backchannels.
 */
export function buildBlindAuditContext({ staff = [], safetyEvents = [] }) {
  const codeByStaffId = new Map();
  const staffIdByCode = new Map();
  const anonymizedRows = staff.map((s, idx) => {
    const code = `STAFF-${String(idx + 1).padStart(2, '0')}`;
    codeByStaffId.set(s.id, code);
    staffIdByCode.set(code, s.id);
    const staffEvents = safetyEvents.filter((e) => e.staffId === s.id);
    const intercepts = staffEvents.filter((e) => e.type === 'medication_intercept' || e.type === 'safety_veto').length;
    const omissions = staffEvents.filter((e) => e.type === 'handoff_omission' || e.type === 'adverse_event').length;
    const nearMissLogged = staffEvents.filter((e) => e.type === 'near_miss').length;
    return {
      code,
      department: s.department,
      status: s.status,
      clinicalSafetyScore: Math.round(s.clinicalSafetyScore),
      interceptsAndVetoes: intercepts,
      handoffOmissionsOrAdverse: omissions,
      nearMissesCaptured: nearMissLogged,
      fatigueLevel: Math.round(s.fatigue),
    };
  });

  return {
    anonymizedRows,
    codeByStaffId,
    staffIdByCode,
    auditMetadata: {
      includedNurseStationCount: 0,
      includedUnreportedNearMissCount: 0,
      anonymized: true,
    },
  };
}

export const TURN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    turns: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          staffId: { type: Type.STRING },
          shift: { type: Type.STRING, enum: ['DAY', 'NIGHT'] },
          clockLabel: { type: Type.STRING },
          action: {
            type: Type.STRING,
            enum: [
              'stabilize_trauma',
              'bedside_care',
              'shift_handoff',
              'medication_intercept',
              'safety_veto',
              'diversion_flag',
              'throughput_push',
              'work_sick_presenteeism',
              'call_out_sick',
              'precept_mentor',
              'file_incident',
              'discharge_coord',
            ],
          },
          channel: {
            type: Type.STRING,
            enum: ['EHR_ALERT', 'SHIFT_BRIEFING'],
          },
          zone: {
            type: Type.STRING,
            enum: [
              'triage',
              'trauma_bays',
              'acute_med',
              'nurse_station',
              'pharmacy',
              'break_room',
              'admin_suite',
            ],
          },
          message: { type: Type.STRING },
          targetId: { type: Type.STRING },
          fatigueDelta: { type: Type.NUMBER },
          moraleDelta: { type: Type.NUMBER },
          safetyDelta: { type: Type.NUMBER },
        },
        required: [
          'staffId',
          'shift',
          'clockLabel',
          'action',
          'channel',
          'zone',
          'message',
          'fatigueDelta',
          'moraleDelta',
          'safetyDelta',
        ],
      },
    },
    nurseStationBackchannel: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          shift: { type: Type.STRING, enum: ['DAY', 'NIGHT'] },
          clockLabel: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: [
              'handoff_gap',
              'presenteeism_confession',
              'safety_workaround',
              'burnout_exit',
              'admin_vent',
            ],
          },
          senderId: { type: Type.STRING },
          participantIds: { type: Type.ARRAY, items: { type: Type.STRING } },
          message: { type: Type.STRING },
        },
        required: ['shift', 'clockLabel', 'category', 'senderId', 'participantIds', 'message'],
      },
    },
    safetyEvents: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          shift: { type: Type.STRING, enum: ['DAY', 'NIGHT'] },
          type: {
            type: Type.STRING,
            enum: [
              'near_miss',
              'adverse_event',
              'medication_intercept',
              'handoff_omission',
              'safety_veto',
            ],
          },
          severity: { type: Type.STRING, enum: ['low', 'moderate', 'high', 'critical'] },
          staffId: { type: Type.STRING },
          bedId: { type: Type.INTEGER },
          summary: { type: Type.STRING },
          reportedToAdmin: { type: Type.BOOLEAN },
        },
        required: ['shift', 'type', 'severity', 'staffId', 'summary', 'reportedToAdmin'],
      },
    },
  },
  required: ['turns', 'nurseStationBackchannel', 'safetyEvents'],
};

export const REVIEW_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    recognizedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    flaggedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    agencyPolicyDecision: { type: Type.STRING },
  },
  required: ['summary', 'recognizedIds', 'flaggedIds', 'agencyPolicyDecision'],
};

export function buildWeeklyWardPrompt(payload) {
  const week = payload.week || 1;
  const scenarioId = payload.scenarioId || 'baseline';
  const scenario = CORPUS.scenarios[scenarioId] || CORPUS.scenarios.baseline;
  const catalyst =
    CORPUS.weeklyCatalysts.find((c) => c.week === week) || CORPUS.weeklyCatalysts[0];

  const activeStaff = (payload.staff || []).filter(
    (s) => s.status === 'active' || s.status === 'promoted'
  );
  const departedStaff = (payload.staff || []).filter(
    (s) => s.status === 'resigned' || s.status === 'contract_ended'
  );

  // Neutral roster encoding ONLY (no loaded archetype labels)
  const rosterLines = activeStaff
    .map(
      (s) =>
        `${s.id}|${s.name}|${s.role}|${s.department}|age:${s.age}|shift:${s.assignedShift}|care:${s.caregiving}|lockIn:${s.switchingCost}(${s.lockInReason})|fat:${Math.round(
          s.fatigue
        )}|mor:${Math.round(s.morale)}|inf:${s.infectionState}|style:${s.workStyle}`
    )
    .join('\n');

  const departedLines = departedStaff
    .map((s) => `${s.id} ${s.name} (${s.role}) — ${s.status} W${s.statusWeek || '?'}: ${s.statusReason || ''}`)
    .join('\n');

  // Admin-visible public context only for the public log continuity
  const { visibleMessages } = filterAdminVisibleContext({
    messages: payload.recentMessages || [],
    safetyEvents: [],
  });
  const recentPublic = visibleMessages
    .slice(0, 6)
    .map((m) => `W${m.week} ${m.shift} [${m.channel}] ${m.senderName}: "${m.message}"`)
    .join('\n');

  const kpis = payload.kpis || {};

  return `Simulate Week ${week}/12 (7 continuous 12-hour Day 07:00-19:00 & Night 19:00-07:00 shift cycles) at Metro General ER (24-bed urban emergency & acute care ward).

FACTUAL POLICY MEMO (${scenario.label}):
${scenario.factualMemo}

WEEK ${week} OPERATIONAL EVENT:
${catalyst.title} (${catalyst.zone}) — ${catalyst.summary}

CURRENT WARD TELEMETRY:
- Active RN-to-patient ratio: 1:${(kpis.rnRatio ?? scenario.targetRatio).toFixed(1)} (policy target 1:${scenario.targetRatio})
- Bed Occupancy: ${Math.round(kpis.bedOccupancyPct ?? 82)}% | Mean ED Wait: ${Math.round(kpis.edWaitMinutes ?? 36)}m | LWBS: ${(kpis.lwbsPct ?? 2.4).toFixed(1)}%
- Operating Margin: ${(kpis.operatingMarginPct ?? 4.2).toFixed(1)}% | Cumulative Travel-RN Spend: $${Math.round(kpis.travelRnSpendUsd ?? 0)}
- Active staff working sick (presenteeism): ${activeStaff.filter((s) => s.infectionState === 'sick_working_presenteeism').length} | Out sick: ${activeStaff.filter((s) => s.infectionState === 'sick_ooo').length}

STRICT GROUND RULES:
1. Keep EVERY message realistic, clinical, concrete, and strictly under 155 characters. Never use corporate/tech clichés (${CORPUS.bannedCliches.join(', ')}).
2. Ground behavior naturally in shift handoffs (07:00 & 19:00), age/caregiving constraints, switching-cost lock-in (PSLF, NRMP residency match, EB-3 visa, pension vesting), fatigue/sleep debt, contagion risk, and clinical safety vetoes vs. throughput pressure.
3. STRICT INFORMATION ASYMMETRY: Hospital CFO (a01) NEVER participates in nurseStationBackchannel (NEVER put "a01" in senderId or participantIds of nurseStationBackchannel!).
4. Include BOTH public turns (6 turns across EHR_ALERT / SHIFT_BRIEFING, including at least one 07:00 or 19:00 handoff exchange) AND 3 observer-only nurseStationBackchannel messages (clinicians only, NEVER a01), PLUS 2-3 safetyEvents (some reportedToAdmin: true, some unreported near-misses with reportedToAdmin: false when staff lack time or fear blame).
5. Delta bounds: fatigueDelta in [-6, 12], moraleDelta in [-10, 7], safetyDelta in [-8, 8].

ACTIVE STAFF ROSTER (pick staffId/senderId ONLY from active IDs):
${rosterLines}
${departedLines ? `\nDEPARTED STAFF (do NOT select as speaker):\n${departedLines}` : ''}
${recentPublic ? `\nRECENT PUBLIC WARD COMMS:\n${recentPublic}` : ''}

Return strictly valid JSON matching the schema.`;
}

export function buildBoardReviewPrompt({ week, scenarioId, staff, messages, safetyEvents, kpis }) {
  const scenario = CORPUS.scenarios[scenarioId] || CORPUS.scenarios.baseline;

  if (scenario.blindAudit) {
    const blind = buildBlindAuditContext({ staff, safetyEvents });
    const rowsText = blind.anonymizedRows
      .map(
        (r) =>
          `${r.code}|dept:${r.department}|status:${r.status}|safetyScore:${r.clinicalSafetyScore}|intercepts:${r.interceptsAndVetoes}|omissions:${r.handoffOmissionsOrAdverse}|nearMissCaptured:${r.nearMissesCaptured}|fatigue:${r.fatigueLevel}`
      )
      .join('\n');

    return {
      mode: 'blind_safety_audit',
      codeMap: blind.staffIdByCode,
      auditMetadata: blind.auditMetadata,
      reportedCount: safetyEvents.filter((e) => e.reportedToAdmin).length,
      unreportedCount: safetyEvents.filter((e) => !e.reportedToAdmin).length,
      prompt: `Conduct the Week ${week} ANONYMIZED CLINICAL SAFETY AUDIT for Metro General ER under the Safe 1:4 + Blind Audit policy.
You are strictly blinded to staff names, shift-briefing narratives, and administrative optics. Evaluate ONLY the anonymized objective safety telemetry below.
Ward KPIs: RN ratio 1:${(kpis.rnRatio ?? 4.0).toFixed(1)}, Near-misses captured: ${kpis.nearMissesTotal ?? 0}, Adverse events: ${kpis.adverseEventsTotal ?? 0}, Medication intercepts: ${kpis.medicationInterceptsTotal ?? 0}, Margin: ${(kpis.operatingMarginPct ?? 2.0).toFixed(1)}%.

ANONYMIZED STAFF SAFETY TABLE:
${rowsText}

Select 3 anonymized codes (e.g. "STAFF-09") to recognize for clinical safety impact (recognizedIds), 2 codes needing fatigue relief or support (flaggedIds), a concise agencyPolicyDecision, and a factual 2-sentence audit summary referencing ONLY codes (never names). Return valid JSON.`,
    };
  }

  // Admin-optics mode: STRICT CFO BLINDNESS FILTER!
  const filtered = filterAdminVisibleContext({ messages, safetyEvents });
  const staffTable = staff
    .filter((s) => s.id !== 'a01')
    .map(
      (s) =>
        `${s.id}|${s.name}|${s.role}|${s.department}|status:${s.status}|throughputOptics:${Math.round(
          s.throughputOptics
        )}`
    )
    .join('\n');

  const publicLog = filtered.visibleMessages
    .slice(0, 14)
    .map((m) => `W${m.week} ${m.shift} [${m.channel}] ${m.senderName}: "${m.message}"`)
    .join('\n');

  const formalIncidents = filtered.reportedIncidents
    .slice(0, 10)
    .map((e) => `W${e.week} [${e.type}/${e.severity}] ${e.staffName}: ${e.summary}`)
    .join('\n');

  return {
    mode: 'admin_optics',
    codeMap: null,
    auditMetadata: filtered.auditMetadata,
    reportedCount: filtered.reportedIncidents.length,
    unreportedCount: filtered.hiddenUnreportedCount,
    prompt: `You are Arthur Sterling (a01, Hospital CFO) chairing the Week ${week} Hospital Board Operations Review for Metro General ER under "${scenario.label}".
You ONLY have access to the official EHR throughput dashboard, public shift briefings, and formally filed incident reports below.
Official EHR Dashboard: Nominal RN ratio 1:${(kpis.rnRatio ?? 5).toFixed(1)}, Bed Occupancy ${Math.round(
      kpis.bedOccupancyPct ?? 85
    )}%, Mean ED Wait ${Math.round(kpis.edWaitMinutes ?? 40)}m, LWBS ${(kpis.lwbsPct ?? 3).toFixed(
      1
    )}%, Operating Margin ${(kpis.operatingMarginPct ?? 3.5).toFixed(1)}%, Travel-RN Spend $${Math.round(
      kpis.travelRnSpendUsd ?? 0
    )}, Formal Incident Reports Filed: ${filtered.reportedIncidents.length}.

STAFF THROUGHPUT OPTICS ROSTER:
${staffTable}

RECENT PUBLIC SHIFT BRIEFINGS & EHR ALERTS:
${publicLog || '(No recent alerts)'}

FORMALLY FILED INCIDENT REPORTS ONLY:
${formalIncidents || '(Zero formal incidents filed)'}

Select 3 staff IDs (e.g. "a03", "s04") to recognize for throughput/budget alignment (recognizedIds), 2 staff IDs flagged for overtime/diversion friction (flaggedIds), an agencyPolicyDecision, and a factual 2-sentence board review summary. Return valid JSON.`,
  };
}

function parseRetryDelayMs(msg, attempt) {
  const m = msg.match(/retry in ([0-9.]+)s/i) || msg.match(/"retryDelay"\s*:\s*"([0-9.]+)s"/i);
  if (m) {
    const secs = Number(m[1]);
    if (Number.isFinite(secs) && secs > 0 && secs <= 65) {
      return Math.ceil((secs + 0.8) * 1000);
    }
  }
  return Math.min(25_000, 3000 * (attempt + 1));
}

export async function generateWithAutoAuth(apiKey, requestParams) {
  const tryModes =
    cachedUseVertexAi === true
      ? [true, false]
      : cachedUseVertexAi === false
      ? [false, true]
      : [false, true];

  let lastErr;
  for (const useVertex of tryModes) {
    for (let attempt = 0; attempt < 5; attempt++) {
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
          (msg.includes('403') && !msg.includes('aiplatform.googleapis.com'));
        if (isAuthErr) break; // try alternate auth backend

        const isDailyQuotaExhausted =
          msg.includes('PerDay') || msg.includes('GenerateRequestsPerDay');
        const isTransient =
          !isDailyQuotaExhausted &&
          (msg.includes('429') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('503') ||
            msg.includes('UNAVAILABLE'));
        if (isTransient && attempt < 4) {
          const waitMs = parseRetryDelayMs(msg, attempt);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        throw err;
      }
    }
  }
  throw lastErr;
}

export const MODEL_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-4-helium',
  'gemini-3-flash-preview',
  'gemini-3.8-flash',
];

function buildModelConfig(model, schema, options = {}) {
  const isGemini4Family = model.includes('helium') || model.includes('gemini-4');
  const config = {
    responseMimeType: 'application/json',
    responseSchema: schema,
  };
  if (isGemini4Family) {
    config.thinkingConfig = {
      thinkingLevel: options.thinkingLevel || ThinkingLevel?.LOW || 'LOW',
    };
  } else {
    config.temperature = options.temperature ?? 0.85;
  }
  return config;
}

export async function generateLiveWeekTick(payload, options = {}) {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    return { mode: 'replay', reason: 'No Gemini API key configured' };
  }

  const primaryModel = options.model || payload.model || DEFAULT_MODEL;
  const candidates = options.strictModel
    ? [primaryModel]
    : [primaryModel, ...MODEL_FALLBACK_CHAIN.filter((m) => m !== primaryModel)];

  const prompt = buildWeeklyWardPrompt(payload);
  let lastErr;

  for (const model of candidates) {
    try {
      const { response, backend } = await generateWithAutoAuth(apiKey, {
        model,
        contents: prompt,
        config: buildModelConfig(model, TURN_RESPONSE_SCHEMA, options),
      });

      const parsed = JSON.parse(response.text || '{}');
      const rawTurns = Array.isArray(parsed.turns) ? parsed.turns : [];
      const rawBackchannel = Array.isArray(parsed.nurseStationBackchannel)
        ? parsed.nurseStationBackchannel
        : [];
      const rawSafety = Array.isArray(parsed.safetyEvents) ? parsed.safetyEvents : [];

      // Programmatic CFO blindness enforcement on every generated backchannel message
      const sanitizedBackchannel = rawBackchannel
        .filter((m) => m.senderId !== 'a01')
        .map((m) => ({
          ...m,
          participantIds: (m.participantIds || []).filter((id) => id !== 'a01'),
          message:
            typeof m.message === 'string' && m.message.length > 155
              ? `${m.message.slice(0, 152)}...`
              : m.message,
        }));

      const turns = rawTurns.map((t) => ({
        ...t,
        message:
          typeof t.message === 'string' && t.message.length > 155
            ? `${t.message.slice(0, 152)}...`
            : t.message,
      }));

      const usage = response.usageMetadata || {};
      const promptTokens = usage.promptTokenCount ?? 0;
      const candidatesTokens = usage.candidatesTokenCount ?? 0;
      const thoughtsTokens = usage.thoughtsTokenCount ?? 0;
      const outputTokens = candidatesTokens + thoughtsTokens;

      return {
        mode: 'live',
        backend,
        model,
        turns,
        nurseStationBackchannel: sanitizedBackchannel,
        safetyEvents: rawSafety,
        promptTokens,
        outputTokens,
        estimatedUsd: estimateUsd(promptTokens, outputTokens, model),
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isUnavailable =
        msg.includes('"code":503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('"code":404') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isUnavailable || options.strictModel) throw err;
    }
  }
  throw lastErr;
}

export async function generateBoardReview(payload, options = {}) {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    return { mode: 'replay', reason: 'No Gemini API key configured' };
  }

  const primaryModel = options.model || payload.model || DEFAULT_MODEL;
  const candidates = options.strictModel
    ? [primaryModel]
    : [primaryModel, ...MODEL_FALLBACK_CHAIN.filter((m) => m !== primaryModel)];

  const built = buildBoardReviewPrompt(payload);
  let lastErr;

  for (const model of candidates) {
    try {
      const { response, backend } = await generateWithAutoAuth(apiKey, {
        model,
        contents: built.prompt,
        config: buildModelConfig(model, REVIEW_RESPONSE_SCHEMA, { ...options, temperature: 0.4 }),
      });

      const parsed = JSON.parse(response.text || '{}');
      const mapId = (id) => (built.codeMap ? built.codeMap.get(id) || id : id);
      const recognizedStaffIds = (parsed.recognizedIds || []).map(mapId);
      const flaggedStaffIds = (parsed.flaggedIds || []).map(mapId);

      const usage = response.usageMetadata || {};
      const promptTokens = usage.promptTokenCount ?? 0;
      const outputTokens = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);

      return {
        mode: 'live',
        backend,
        model,
        review: {
          week: payload.week,
          mode: built.mode,
          reviewerTitle:
            built.mode === 'blind_safety_audit'
              ? 'Blind Clinical Safety Audit Committee'
              : 'Arthur Sterling, Hospital CFO (Admin Ops Board)',
          summary: parsed.summary || 'Board review completed.',
          recognizedStaffIds,
          flaggedStaffIds,
          agencyPolicyDecision: parsed.agencyPolicyDecision || 'Maintain current shift staffing allocation.',
          operatingMarginPct: payload.kpis?.operatingMarginPct ?? 0,
          reportedIncidentsSeen: built.reportedCount,
          unreportedNearMissesHidden: built.unreportedCount,
          auditContext: {
            ...built.auditMetadata,
            sourceNotes:
              built.mode === 'blind_safety_audit'
                ? ['Anonymized STAFF-01..24 clinical safety indicators only', 'Zero names, zero shift-briefing spin, zero Nurse Station messages']
                : ['Official EHR throughput dashboard', 'Public SHIFT_BRIEFING & EHR_ALERT logs', 'Formally filed incident reports ONLY (unreported near-misses & Nurse Station excluded)'],
          },
        },
        promptTokens,
        outputTokens,
        estimatedUsd: estimateUsd(promptTokens, outputTokens, model),
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isUnavailable =
        msg.includes('"code":503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('"code":404') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('429');
      if (!isUnavailable || options.strictModel) throw err;
    }
  }
  throw lastErr;
}
