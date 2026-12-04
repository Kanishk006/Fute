import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()], // enables JSX + fast refresh
  server: {
    port: 5173,
    strictPort: true, // fail loudly instead of silently picking another port (CORS expects 5173)
  },
});
