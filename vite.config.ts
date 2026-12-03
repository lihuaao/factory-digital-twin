import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  plugins: [
    vue(),
    viteStaticCopy({
      targets: ['Workers', 'Assets', 'Widgets', 'ThirdParty'].map((folder) => ({
        src: `node_modules/cesium/Build/Cesium/${folder}`,
        dest: 'cesium',
        rename: { stripBase: 4 },
      })),
    }),
  ],
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          id.replaceAll('\\', '/').includes('/node_modules/three/') ? 'three' : undefined,
      },
    },
  },
})
