import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdir, writeFile } from 'node:fs/promises';

const result = await build({
  configFile: false,
  publicDir: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false,
    cssCodeSplit: false,
    rollupOptions: { input: 'studio/main.tsx', output: { format: 'iife', inlineDynamicImports: true } },
  },
});
const js = result.output.find((x) => x.type === 'chunk').code;
const css = result.output.find((x) => x.fileName.endsWith('.css')).source;
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="challenge" content="__CHALLENGE__">
<title>白昼声场 · 创作者工作台</title>
<link rel="stylesheet" href="https://fonts.loli.net/css2?family=Bodoni+Moda:wght@500;600&family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600&family=Noto+Sans+SC:wght@400;500;600&family=Noto+Serif+SC:wght@500;600&display=swap">
<style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir('worker/generated', { recursive: true });
await writeFile('worker/generated/studioBundle.ts', 'export default ' + JSON.stringify(html) + ';\n');
