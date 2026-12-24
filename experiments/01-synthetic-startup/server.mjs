import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 8080);
const MODEL_NAME = 'gemini-3.5-flash-lite';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/status') {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ hasGeminiKey: hasKey, model: MODEL_NAME }));
    return;
  }

  if (url.pathname === '/api/tick') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ mode: 'demo', reason: 'GEMINI_API_KEY not set' }));
      return;
    }

    let body = '';
    for await (const chunk of req) body += chunk;

    try {
      const payload = JSON.parse(body);
      const ai = new GoogleGenAI({ apiKey });
      const activeRoster = (payload.employees || [])
        .filter((e) => e.status === 'active' || e.status === 'promoted')
        .map(
          (e) =>
            `${e.id}|${e.name}|${e.role}|${e.department}|${e.archetype}|out:${Math.round(e.output)}|vis:${Math.round(e.visibility)}|mor:${Math.round(e.morale)}`
        )
        .join('\n');

      const prompt = `You are simulating Week ${payload.week}/24 of "Startup Sim", a 25-person Series A AI startup ($${(payload.arrUsd / 1e6).toFixed(2)}M ARR, ${payload.runwayMonths.toFixed(1)}mo runway).
Active Scenario Rule: ${payload.scenario.label} — ${payload.scenario.description}

Active Employees (id|name|role|dept|archetype|output|visibility|morale):
${activeRoster}

Select 8 active employees to take an action this week across #general, #eng, #sales, and #watercooler.
Keep messages punchy (under 140 chars). Return ONLY valid JSON matching the schema.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          temperature: 0.85,
          responseMimeType: 'application/json',
          responseSchema: {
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
                      ],
                    },
                    channel: {
                      type: Type.STRING,
                      enum: ['#general', '#eng', '#sales', '#watercooler'],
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
          },
        },
      });

      const parsed = JSON.parse(response.text || '{"turns":[]}');
      const usage = response.usageMetadata;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          mode: 'live',
          model: MODEL_NAME,
          turns: Array.isArray(parsed.turns) ? parsed.turns : [],
          promptTokens: usage?.promptTokenCount ?? 1300,
          outputTokens: usage?.candidatesTokenCount ?? 750,
        })
      );
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          mode: 'demo',
          reason: err instanceof Error ? err.message : 'Live API fallback',
        })
      );
    }
    return;
  }

  // Static files from dist/
  const reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Veloce AI listening on http://0.0.0.0:${PORT}`);
});
