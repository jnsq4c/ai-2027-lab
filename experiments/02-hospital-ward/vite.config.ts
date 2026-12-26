import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error ESM JS module shared with server.mjs
import { DEFAULT_MODEL, generateLiveWeekTick, generateBoardReview, resolveApiKey } from './simApi.mjs';

function metroErSwarmApiPlugin(): Plugin {
  return {
    name: 'metro-er-swarm-api',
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
        let body = '';
        for await (const chunk of req) body += chunk;
        try {
          const payload = JSON.parse(body);
          const result = await generateLiveWeekTick(payload);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              mode: 'replay',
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
        let body = '';
        for await (const chunk of req) body += chunk;
        try {
          const payload = JSON.parse(body);
          const result = await generateBoardReview(payload);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              mode: 'replay',
              reason: err instanceof Error ? err.message : 'Live review fallback',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), metroErSwarmApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5174,
  },
});
