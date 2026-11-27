
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
    const isWidgetBuild = mode === 'widget';

    return {
        plugins: [
            react(),
            tailwindcss(),
        ],

        define: {
            'process.env.NODE_ENV': JSON.stringify('production'),
        },

        publicDir: isWidgetBuild ? false : 'public',

        build: isWidgetBuild
            ? {
                outDir: resolve(__dirname, 'dist'),
                emptyOutDir: false,
                cssCodeSplit: false,

                lib: {
                    entry: resolve(
                        __dirname,
                        'src/components/widget/widget-entry.jsx'
                    ),
                    name: 'ChatSupportWidget',
                    formats: ['iife'],
                    fileName: () => 'widget.js',
                },
            }
            : {
                outDir: 'dist',
                emptyOutDir: true,
            },
    };
});
