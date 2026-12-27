import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [vue()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3200' } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vue: ['vue', 'pinia', 'vue-router'],
          ui: [
            'element-plus/es/components/date-picker/index.mjs',
            'element-plus/es/components/select/index.mjs',
          ],
        },
      },
    },
  },
})
