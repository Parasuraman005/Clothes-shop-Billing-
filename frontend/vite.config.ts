import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_SEO_ORIGIN = 'https://ais-pre-xxgwokf7gk3qtbh2vemzrh-13777060248.asia-east1.run.app';

function resolveProductionSeoOrigin(envSiteUrl?: string): string | null {
  const netlifyProdUrl =
    process.env.NETLIFY === 'true' && process.env.CONTEXT === 'production'
      ? process.env.URL
      : '';
  const candidate = (process.env.SITE_URL || envSiteUrl || netlifyProdUrl || '').trim();
  if (!candidate || candidate === 'MY_APP_URL') {
    return null;
  }
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

export default defineConfig(({ mode }) => {
  const env = {
    ...loadEnv(mode, ROOT_DIR, ''),
    ...loadEnv(mode, __dirname, ''),
  };
  const apiProxyTarget = (env.VITE_API_PROXY_TARGET || 'http://localhost:3000').trim();
  const outDir = path.resolve(__dirname, 'dist');

  return {
    root: __dirname,
    envDir: __dirname,
    build: {
      outDir,
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(outDir, 'src/assets');
          if (fs.existsSync(outDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      {
        name: 'sync-seo-site-url',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const targetOrigin = resolveProductionSeoOrigin(env.SITE_URL);
          if (!targetOrigin || targetOrigin === DEFAULT_SEO_ORIGIN) return;
          for (const filename of ['robots.txt', 'sitemap.xml']) {
            const filePath = path.join(outDir, filename);
            if (fs.existsSync(filePath)) {
              const content = fs.readFileSync(filePath, 'utf8');
              fs.writeFileSync(
                filePath,
                content.replaceAll(DEFAULT_SEO_ORIGIN, targetOrigin),
                'utf8'
              );
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': __dirname,
      },
    },
    server: {
      port: 5173,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
