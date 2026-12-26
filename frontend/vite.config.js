import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // A fixed port, because the backend's CORS list names it.
  server: { port: 5173, strictPort: true },
});
