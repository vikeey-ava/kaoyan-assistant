import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const resolve = createRequire(import.meta.url).resolve;
const assets = ['chi_sim', 'eng'].map((code) => ({
    fileName: 'ocr/' + code + '.traineddata.gz',
    path: resolve(
        '@tesseract.js-data/' +
            code +
            '/4.0.0_best_int/' +
            code +
            '.traineddata.gz'
    ),
}));
assets.push(
    {
        fileName: 'ocr/worker.min.js',
        path: resolve('tesseract.js/dist/worker.min.js'),
    },
    {
        fileName: 'ocr/core.wasm.js',
        path: resolve('tesseract.js-core/tesseract-core-lstm.wasm.js'),
    }
);
// https://vite.dev/config/
export default defineConfig({
    plugins: [
        react(),
        tailwindcss(),
        {
            name: 'local-ocr-languages',
            configureServer(server) {
                for (const lang of assets)
                    server.middlewares.use('/' + lang.fileName, (_, res) => {
                        res.setHeader(
                            'Content-Type',
                            lang.fileName.endsWith('.js')
                                ? 'text/javascript'
                                : 'application/octet-stream'
                        );
                        res.end(readFileSync(lang.path));
                    });
            },
            generateBundle() {
                for (const lang of assets)
                    this.emitFile({
                        type: 'asset',
                        fileName: lang.fileName,
                        source: readFileSync(lang.path),
                    });
            },
        },
    ],
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, './src'),
        },
    },
    server: {
        proxy: {
            '/api': {
                target: process.env.STUDY_GATEWAY || 'http://localhost:3000',
                // Preserve the browser-facing Host so the backend can compare it
                // with Origin. Vite's string shorthand enables changeOrigin.
                changeOrigin: false,
            },
        },
    },
});
