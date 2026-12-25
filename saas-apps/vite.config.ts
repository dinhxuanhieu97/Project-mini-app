import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import config from './app-config.json';
import { zaloBuild } from './zalo-build';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  ...(mode === 'zalo' ? zaloBuild(loadEnv(mode, '.'), config) : {}),
}));
