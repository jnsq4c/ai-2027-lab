import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { GoogleGenAI, Type } from '@google/genai';

const MODEL_NAME = 'gemini-3.5-flash-lite';

function geminiSwarmApiPlugin(): Plugin {
  return {
    name: 'gemini-swarm-api',
    configureServer(server) {
      server.middlewares.use('/api/status', (_req, res) => {
        const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            hasGeminiKey: hasKey,
            model: MODEL_NAME,
          })
        );
      });

      server.middlewares.use('/api/tick', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        const apiKey = process.env.GEMINI_API_KEY?.trim();
        if (!apiKey) {
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(JSON.stringify({ mode: 'demo', reason: 'GEMINI_API_KEY not set' }));
          return;
        }

        let body = '';
        for await (const chunk of req) {
          body += chunk;
        }

        try {
          const payload = JSON.parse(body) as {
            week: number;
            scenario: { id: string; label: string; description: string };
            employees: Array<{
              id: string;
              name: string;
              role: string;
              department: string;
              archetype: string;
              output: number;
              visibility: number;
              morale: number;
              status: string;
            }>;
            arrUsd: number;
            runwayMonths: number;
          };

          const ai = new GoogleGenAI({ apiKey });

          const activeRoster = payload.employees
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
Make the contrast between Quiet 10x Builders (high output_delta, low visibility_delta) and Slack Politicians (low/negative output_delta, high visibility_delta) sharp, witty, and realistic for a Series A startup.
Keep messages punchy (under 140 chars).
Return ONLY valid JSON matching the schema.`;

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

          const text = response.text ?? '{"turns":[]}';
          const parsed = JSON.parse(text);
          const usage = response.usageMetadata;

          res.setHeader('Content-Type', 'application/json');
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
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              mode: 'demo',
              reason: err instanceof Error ? err.message : 'Live API fallback',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), geminiSwarmApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
