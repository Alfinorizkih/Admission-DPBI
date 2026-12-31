import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { PUBLIC_MEDIA_DIR, db, initDatabase, purgeExpiredSupportMessages } from './server/db';
import { csrfGuard } from './server/auth';
import { publicRouter } from './server/routes/publicRoutes';
import { participantRouter } from './server/routes/participantRoutes';
import { adminRouter } from './server/routes/adminRoutes';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  initDatabase();

  // Periodic 7-day support message cleanup (runs every 6 hours)
  setInterval(() => {
    purgeExpiredSupportMessages();
  }, 6 * 60 * 60 * 1000).unref();

  const app = express();
  app.set('trust proxy', 1);

  app.use((_, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use('/api', csrfGuard);

  // Path-confined public CMS/Gallery image & PDF document delivery
  app.get('/api/public/media-file/:filename', (req, res) => {
    const rawName = path.basename(String(req.params.filename || ''));
    if (!rawName || !/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).json({ error: 'Nama berkas media tidak valid.' });
    }
    const targetPath = path.resolve(PUBLIC_MEDIA_DIR, rawName);
    if (!targetPath.startsWith(PUBLIC_MEDIA_DIR + path.sep) || !fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Berkas media tidak ditemukan.' });
    }
    res.setHeader('Content-Disposition', `inline; filename="${rawName}"`);
    return res.sendFile(targetPath);
  });

  app.use('/api/public', publicRouter);
  app.use('/api/participant', participantRouter);
  app.use('/api/admin', adminRouter);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'dpbi-recruitment-portal', timestamp: new Date().toISOString() });
  });

  app.get('/robots.txt', (req, res) => {
    const base = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /portal\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const articles = db
      .prepare("SELECT slug, updated_at FROM cms_articles WHERE status = 'published' ORDER BY updated_at DESC LIMIT 50")
      .all() as Array<{ slug: string; updated_at: string }>;
    const urls = [
      { loc: `${base}/`, priority: '1.0' },
      { loc: `${base}/tentang`, priority: '0.8' },
      { loc: `${base}/program`, priority: '0.9' },
      { loc: `${base}/panduan`, priority: '0.8' },
      { loc: `${base}/jadwal`, priority: '0.8' },
      { loc: `${base}/faq`, priority: '0.8' },
      { loc: `${base}/daftar`, priority: '0.9' },
      { loc: `${base}/daftar-akun`, priority: '0.8' },
      { loc: `${base}/hasil-seleksi`, priority: '0.8' },
      { loc: `${base}/kontak`, priority: '0.7' },
      ...articles.map((a) => ({ loc: `${base}/?artikel=${encodeURIComponent(a.slug)}`, priority: '0.7', lastmod: a.updated_at.slice(0, 10) })),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(
        (u: any) =>
          `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`
      )
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    }).then((vite) => {
      viteMiddleware = vite.middlewares;
      return vite;
    });

    viteReady.catch((err) => {
      console.error('Vite dev server initialization error:', err);
    });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          const vite = await viteReady;
          viteMiddleware = vite.middlewares;
        }
        return viteMiddleware(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DPBI Portal server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DPBI Portal server:', err);
  process.exit(1);
});
