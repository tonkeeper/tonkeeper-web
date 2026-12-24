import { defineConfig, type Rollup } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { sharedConfig } from './vite.config.shared';

// Mozilla's add-on validator refuses any text file of 5 MB or more, so the popup's
// startup dependencies are split out of main.js into a vendor chunk.
const collectStaticallyLoaded = (meta: Rollup.ManualChunkMeta) => {
    const loaded = new Set<string>();
    const queue = [...meta.getModuleIds()].filter(id => meta.getModuleInfo(id)?.isEntry);
    while (queue.length) {
        const id = queue.pop()!;
        if (loaded.has(id)) continue;
        loaded.add(id);
        queue.push(...(meta.getModuleInfo(id)?.importedIds ?? []));
    }
    return loaded;
};

let staticallyLoaded: Set<string> | undefined;

// Lazily loaded dependencies keep their own chunks, so only startup code moves.
const vendorChunk = (id: string, meta: Rollup.ManualChunkMeta) => {
    if (!id.includes('/node_modules/')) return undefined;
    staticallyLoaded ??= collectStaticallyLoaded(meta);
    if (!staticallyLoaded.has(id)) return undefined;
    return 'vendor';
};

export default defineConfig(async () => {
    const { injectCSP, metaTagCspConfig, webPushConnectSrc } = await import(
        '@tonkeeper/core/dist/utils/csp'
    );
    return {
        ...sharedConfig,
        plugins: [
            ...sharedConfig.plugins,
            react(),
            injectCSP({
                ...metaTagCspConfig,
                'connect-src': [...metaTagCspConfig['connect-src'], ...webPushConnectSrc]
            })
        ],
        publicDir: 'public',
        build: {
            ...sharedConfig.build,
            rollupOptions: {
                ...sharedConfig.build.rollupOptions,
                input: {
                    main: resolve(__dirname, 'index.html')
                },
                output: {
                    entryFileNames: 'static/js/[name].[hash].js',
                    chunkFileNames: 'static/js/[name].[hash].js',
                    assetFileNames: 'static/[name].[hash][extname]',
                    manualChunks: vendorChunk
                }
            }
        }
    };
});
