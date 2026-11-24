import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const httpsKeyPath = process.env.VITE_HTTPS_KEY || path.resolve(__dirname, '.certs/key.pem')
const httpsCertPath = process.env.VITE_HTTPS_CERT || path.resolve(__dirname, '.certs/cert.pem')
const hasExplicitCertFiles =
  Boolean(process.env.VITE_HTTPS_CERT) &&
  Boolean(process.env.VITE_HTTPS_KEY) &&
  fs.existsSync(httpsKeyPath) &&
  fs.existsSync(httpsCertPath)
const wantsHttps =
  process.env.VITE_HTTPS !== '0' && (process.env.VITE_HTTPS === '1' || hasExplicitCertFiles)
const httpsConfig =
  wantsHttps && fs.existsSync(httpsKeyPath) && fs.existsSync(httpsCertPath)
    ? {
        key: fs.readFileSync(httpsKeyPath),
        cert: fs.readFileSync(httpsCertPath),
      }
    : undefined

if (process.env.VITE_HTTPS === '1' && !httpsConfig) {
  console.warn(
    `[vite] VITE_HTTPS=1 is set, but cert/key files were not found at ${httpsCertPath} and ${httpsKeyPath}; falling back to HTTP.`,
  )
}

function unityBrotliHeadersPlugin(): Plugin {
  const applyBrotliHeaders = (
    url: string | undefined,
    setHeader: (name: string, value: string) => void,
  ) => {
    if (!url || !url.startsWith('/unity-build/')) return
    const clean = url.split('?')[0]
    if (clean.endsWith('.wasm.br')) {
      setHeader('Content-Encoding', 'br')
      setHeader('Content-Type', 'application/wasm')
    } else if (clean.endsWith('.js.br')) {
      setHeader('Content-Encoding', 'br')
      setHeader('Content-Type', 'application/javascript')
    } else if (clean.endsWith('.data.br')) {
      setHeader('Content-Encoding', 'br')
      setHeader('Content-Type', 'application/octet-stream')
    }
  }

  return {
    name: 'freeguy-unity-brotli-headers',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        applyBrotliHeaders(req.url, (k, v) => res.setHeader(k, v))
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        applyBrotliHeaders(req.url, (k, v) => res.setHeader(k, v))
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), unityBrotliHeadersPlugin()],
  resolve: {
    alias: {
      '@regions': path.resolve(__dirname, '../regions'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
  server: {
    fs: {
      allow: ['..'],
    },
    port: 3000,
    ...(httpsConfig ? { https: httpsConfig } : {}),
    allowedHosts: [
      'multipointed-vanna-nonrectangularly.ngrok-free.dev',
      'tannedcung-no-ubuntu',
      'tannedcung-no-ubuntu.tail62bfda.ts.net',
      '.ts.net',
      'freeguy.local',
      'nahang.local',
      'freeguy.internal',
      '.local',
      '100.91.24.54',
    ],
    // These proxies are only used when running Vite directly (no Docker/nginx).
    // In Docker, nginx routes /api/* and /accounts/* to the backend directly.
    proxy: {
      '/api/v2': {
        target: 'http://localhost:8001',
        changeOrigin: true,
        ws: true,
      },
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            const host = req.headers['host'] || 'localhost:3000'
            proxyReq.setHeader('X-Forwarded-Host', host)
            proxyReq.setHeader('X-Forwarded-Proto', httpsConfig ? 'https' : 'http')
          })
        },
      },
      '/accounts': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            const host = req.headers['host'] || 'localhost:3000'
            proxyReq.setHeader('X-Forwarded-Host', host)
            proxyReq.setHeader('X-Forwarded-Proto', httpsConfig ? 'https' : 'http')
          })
        },
      },
    },
  },
  ...(httpsConfig
    ? {
        preview: {
          https: httpsConfig,
          allowedHosts: [
            'multipointed-vanna-nonrectangularly.ngrok-free.dev',
            'tannedcung-no-ubuntu',
            'tannedcung-no-ubuntu.tail62bfda.ts.net',
            '.ts.net',
            'freeguy.local',
            'nahang.local',
            'freeguy.internal',
            '.local',
            '100.91.24.54',
          ],
        },
      }
    : {}),
  build: {
    outDir: 'dist',
  },
})
