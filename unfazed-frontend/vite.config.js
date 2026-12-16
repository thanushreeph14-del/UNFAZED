import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_')
  const tunnelHosts = (environment.VITE_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean)

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: [
        'localhost',
        '.localhost',
        '127.0.0.1',
        ...tunnelHosts,
      ],
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
        },
        '/socket.io': {
          target: 'http://localhost:5000',
          ws: true,
        },
      },
    },
  }
})
