import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const STATIC_FILES = ['style.css', 'app.js', 'data.json', 'README.md'];

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      {
        name: 'copy-static-storefront',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = path.resolve(__dirname);
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          for (const file of STATIC_FILES) {
            const src = path.join(rootDir, file);
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, path.join(distDir, file));
            }
          }
          const assetsDir = path.join(rootDir, 'assets');
          if (fs.existsSync(assetsDir)) {
            fs.cpSync(assetsDir, path.join(distDir, 'assets'), {
              recursive: true,
              force: true,
            });
          }
        },
      },
    ],
    build: {
      assetsInlineLimit: 0,
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
