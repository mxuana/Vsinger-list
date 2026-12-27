import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.wrangler/**',
        '**/*.sql',
        '**/worker/**',
        '**/studio/**',
        '**/scripts/**',
        '**/tests/**',
      ],
    },
  },
  plugins: [react(), tailwindcss()],
});
