import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createAiProxyHandler, type AiProxyEnv } from './server/aiProxy';

function aiProxyPlugin(env: AiProxyEnv): Plugin {
  const handler = createAiProxyHandler(env);
  return {
    name: 'tobeguitarhero-ai-proxy',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), aiProxyPlugin(env)],
    server: {
      port: 5173,
    },
  };
});
