import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './'：构建产物可以放在任意子路径的静态托管上
// 开发时 /api 转发到 Node 服务的默认端口
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { proxy: { '/api': 'http://127.0.0.1:4173' } },
});
