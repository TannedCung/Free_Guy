import fs from 'node:fs'
import type { OutgoingHttpHeader, OutgoingHttpHeaders, ServerResponse } from 'node:http'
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

export interface UnityBrotliHeaders {
  contentEncoding: 'br'
  contentType: 'application/wasm' | 'application/javascript' | 'application/octet-stream'
}

export function resolveUnityBrotliHeaders(url: string | undefined): UnityBrotliHeaders | null {
  if (!url || !url.startsWith('/unity-build/')) return null
  const clean = url.split('?')[0]
  if (clean.endsWith('.wasm.unityweb') || clean.endsWith('.wasm.br')) {
    return { contentEncoding: 'br', contentType: 'application/wasm' }
  }
  if (
    clean.endsWith('.framework.js.unityweb') ||
    clean.endsWith('.js.unityweb') ||
    clean.endsWith('.js.br')
  ) {
    return { contentEncoding: 'br', contentType: 'application/javascript' }
  }
  if (clean.endsWith('.data.unityweb') || clean.endsWith('.data.br')) {
    return { contentEncoding: 'br', contentType: 'application/octet-stream' }
  }
  return null
}

function stripContentHeaders(headers: OutgoingHttpHeaders): OutgoingHttpHeaders {
  const cleaned: OutgoingHttpHeaders = {}
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase()
    if (lower !== 'content-type' && lower !== 'content-encoding') {
      cleaned[key] = value
    }
  }
  return cleaned
}

function extractContentType(
  headers: OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined,
  res: ServerResponse,
): string {
  if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'content-type' && value !== undefined) {
        return Array.isArray(value) ? value.join(', ') : String(value)
      }
    }
  }
  const existing = res.getHeader('content-type')
  if (existing === undefined) return ''
  return Array.isArray(existing) ? existing.join(', ') : String(existing)
}

function applyUnityBrotliHeadersMiddleware(
  req: { url?: string; headers?: Record<string, string | string[] | undefined> },
  res: ServerResponse,
  next: () => void,
): void {
  const matched = resolveUnityBrotliHeaders(req.url)
  if (!matched) {
    next()
    return
  }

  // .unityweb / .br payloads are already Brotli-compressed on disk. Strip Accept-Encoding
  // before Vite preview's built-in `compression` middleware runs so it never double-gzips
  // the Brotli stream (which otherwise causes Chrome ERR_CONTENT_DECODING_FAILED).
  if (req.headers) {
    delete req.headers['accept-encoding']
  }

  // Intercept writeHead so static middleware (sirv in vite dev/preview) cannot
  // overwrite Content-Type with application/octet-stream for .unityweb payloads,
  // while leaving SPA index.html (text/html) and 4xx/5xx error responses untouched.
  const origWriteHead = res.writeHead.bind(res)
  res.writeHead = ((
    statusCode: number,
    statusMessageOrHeaders?: string | OutgoingHttpHeaders | OutgoingHttpHeader[],
    maybeHeaders?: OutgoingHttpHeaders | OutgoingHttpHeader[],
  ) => {
    const rawHeaders =
      typeof statusMessageOrHeaders === 'string' ? maybeHeaders : statusMessageOrHeaders
    const contentType = extractContentType(rawHeaders, res).toLowerCase()
    const isHtmlFallback = contentType.includes('text/html')

    if (statusCode >= 200 && statusCode < 400 && !isHtmlFallback) {
      res.setHeader('Content-Encoding', matched.contentEncoding)
      res.setHeader('Content-Type', matched.contentType)
      if (typeof statusMessageOrHeaders === 'string') {
        const sanitized =
          maybeHeaders && typeof maybeHeaders === 'object' && !Array.isArray(maybeHeaders)
            ? stripContentHeaders(maybeHeaders)
            : maybeHeaders
        return origWriteHead(statusCode, statusMessageOrHeaders, sanitized)
      }
      const sanitized =
        statusMessageOrHeaders &&
        typeof statusMessageOrHeaders === 'object' &&
        !Array.isArray(statusMessageOrHeaders)
          ? stripContentHeaders(statusMessageOrHeaders)
          : statusMessageOrHeaders
      return origWriteHead(statusCode, sanitized)
    }

    if (typeof statusMessageOrHeaders === 'string') {
      return origWriteHead(statusCode, statusMessageOrHeaders, maybeHeaders)
    }
    return origWriteHead(statusCode, statusMessageOrHeaders)
  }) as typeof res.writeHead

  next()
}

function unityBrotliHeadersPlugin(): Plugin {
  return {
    name: 'freeguy-unity-brotli-headers',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        applyUnityBrotliHeadersMiddleware(req, res, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        applyUnityBrotliHeadersMiddleware(req, res, next)
      })
    },
  }
}

function localAssetsFallbackPlugin(): Plugin {
  const localAssetsRoot = path.resolve(__dirname, '../api/static_dirs/assets')
  const localRegionsRoot = path.resolve(__dirname, '../../packages/regions')
  const mimeByExt: Record<string, string> = {
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.raw': 'application/octet-stream',
  }

  const serveFromRoot = (
    prefix: string,
    rootDir: string,
    req: { url?: string },
    res: ServerResponse,
    next: () => void,
  ) => {
    const cleanUrl = (req.url ?? '').split('?')[0]
    if (!cleanUrl.startsWith(prefix)) {
      next()
      return
    }
    const relPath = decodeURIComponent(cleanUrl.slice(prefix.length))
    const resolved = path.resolve(rootDir, relPath)
    if (!resolved.startsWith(rootDir + path.sep) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      next()
      return
    }
    const ext = path.extname(resolved).toLowerCase()
    res.setHeader('Content-Type', mimeByExt[ext] ?? 'application/octet-stream')
    fs.createReadStream(resolved).pipe(res)
  }

  return {
    name: 'freeguy-local-assets-fallback',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        serveFromRoot('/assets/', localAssetsRoot, req, res, () => {
          serveFromRoot('/regions/', localRegionsRoot, req, res, next)
        })
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        serveFromRoot('/assets/', localAssetsRoot, req, res, () => {
          serveFromRoot('/regions/', localRegionsRoot, req, res, next)
        })
      })
    },
  }
}

const allowedHosts = (process.env.VITE_ALLOWED_HOSTS || '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), unityBrotliHeadersPlugin(), localAssetsFallbackPlugin()],
  resolve: {
    alias: {
      '@regions': path.resolve(__dirname, '../../packages/regions'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: [
      '**/node_modules/**',
      '**/.node_modules_root_backup/**',
      '**/dist/**',
      '**/.{idea,git,cache,output,temp}/**',
    ],
  },
  server: {
    fs: {
      allow: ['../..'],
    },
    port: 3000,
    ...(httpsConfig ? { https: httpsConfig } : {}),
    ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
    // These proxies are only used when running Vite directly (no Docker/nginx).
    // In Docker, nginx routes /api/* and /accounts/* to the backend directly.
    proxy: {
      '/ws': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        ws: true,
      },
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
          ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
        },
      }
    : {}),
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          three: ['three'],
          phaser: ['phaser'],
        },
      },
    },
  },
})
