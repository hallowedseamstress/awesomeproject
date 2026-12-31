import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// GitHub Pages 项目站点地址：https://hallowedseamstress.github.io/awesomeproject/
export default defineConfig({
  base: '/awesomeproject/',
  plugins: [vue()],
})
