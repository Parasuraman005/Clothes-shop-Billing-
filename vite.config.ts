import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, __dirname, '');
  return {
    root: path.resolve(__dirname, 'frontend'),
    envDir: __dirname,
    build: {
      outDir: path.resolve(__dirname, 'dist'),
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies frontend/src/assets into dist/src/assets so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'frontend/src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'sync-seo-site-url',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const targetOrigin = resolveProductionSeoOrigin(env.SITE_URL);
          if (!targetOrigin || targetOrigin === DEFAULT_SEO_ORIGIN) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          for (const filename of ['robots.txt', 'sitemap.xml']) {
            const filePath = path.join(distDir, filename);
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
        '@': path.resolve(__dirname, 'frontend'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
