import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error ESM JS module shared with server.mjs
import { DEFAULT_MODEL, generateLiveExecReview, generateLiveWeekTick, resolveApiKey } from './simApi.mjs';

const MAX_BODY_BYTES = 256 * 1024;

async function readJsonBody(req: AsyncIterable<Buffer | string>): Promise<unknown> {
  let bytes = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buf.length;
    if (bytes > MAX_BODY_BYTES) {
      const err = new Error(`Request body exceeds ${MAX_BODY_BYTES} byte limit`) as Error & {
        statusCode?: number;
      };
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function geminiSwarmApiPlugin(): Plugin {
  return {
    name: 'gemini-swarm-api',
    configureServer(server) {
      server.middlewares.use('/api/status', (_req, res) => {
        const hasKey = Boolean(resolveApiKey());
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            hasGeminiKey: hasKey,
            model: DEFAULT_MODEL,
          })
        );
      });

      server.middlewares.use('/api/tick', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        try {
          const payload = await readJsonBody(req);
          const result = await generateLiveWeekTick(payload);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.setHeader('Content-Type', 'application/json');
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 413) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: (err as Error).message }));
            return;
          }
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              mode: 'demo',
              reason: err instanceof Error ? err.message : 'Live API fallback',
            })
          );
        }
      });

      server.middlewares.use('/api/review', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        try {
          const payload = await readJsonBody(req);
          const result = await generateLiveExecReview(payload);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.setHeader('Content-Type', 'application/json');
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 413) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: (err as Error).message }));
            return;
          }
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              mode: 'demo',
              reason: err instanceof Error ? err.message : 'Live review API fallback',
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
