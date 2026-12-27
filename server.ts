import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import {createServer as createViteServer} from 'vite';
import {getCloudFormationBundle} from './server/cloudformationBuilder.ts';
import {getCognitoArchitectureSummary, resolveOwnerContext} from './server/cognitoConfig.ts';
import {isValidCode, store} from './server/store.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '100kb'}));

  // -------------------------------------------------------------------------
  // Management API routes (/api/*)
  // Cognito middleware is retained in server/cognitoConfig.ts for architecture
  // setup; auth enforcement defaults to false so the UI works directly.
  // -------------------------------------------------------------------------
  app.get('/api/links', (req, res) => {
    resolveOwnerContext(req.headers.authorization);
    res.json({
      links: store.listLinks(),
      summary: store.getSummary(),
    });
  });

  app.post('/api/links', (req, res) => {
    const {owner} = resolveOwnerContext(req.headers.authorization);
    const body = req.body ?? {};
    const result = store.createLink({
      destination: typeof body.destination === 'string' ? body.destination : '',
      alias: typeof body.alias === 'string' ? body.alias : undefined,
      expiresAt: typeof body.expiresAt === 'string' && body.expiresAt ? body.expiresAt : null,
      alertThreshold:
        body.alertThreshold === '' || body.alertThreshold === undefined || body.alertThreshold === null
          ? null
          : Number(body.alertThreshold),
      owner,
    });

    if (!result.ok) {
      res.status(result.status).json({error: result.error});
      return;
    }

    res.status(201).json({
      link: result.link,
      summary: store.getSummary(),
    });
  });

  app.get('/api/links/:code/stats', (req, res) => {
    const code = req.params.code;
    if (!isValidCode(code)) {
      res.status(400).json({error: 'Invalid short code format.'});
      return;
    }
    const stats = store.getStats(code);
    if (!stats) {
      res.status(404).json({error: 'Link not found.'});
      return;
    }
    res.json(stats);
  });

  app.delete('/api/links/:code', (req, res) => {
    const code = req.params.code;
    if (!isValidCode(code)) {
      res.status(400).json({error: 'Invalid short code format.'});
      return;
    }
    const result = store.deleteLink(code);
    if (!result.deleted) {
      res.status(404).json({error: 'Link not found.'});
      return;
    }
    res.json({
      deleted: code,
      removedItems: result.removedItems,
      summary: store.getSummary(),
    });
  });

  // -------------------------------------------------------------------------
  // Redirect Lambda path (/r/:code)
  // Pass ?mode=inspect to test and view the 302 response metadata inline.
  // -------------------------------------------------------------------------
  app.get('/r/:code', (req, res) => {
    const code = req.params.code;
    const inspectMode = req.query.mode === 'inspect';

    const outcome = store.recordClick(code, {count: 1});
    if (!outcome.found || outcome.expired || !outcome.link) {
      const reason = outcome.expired
        ? 'This short link has expired and is no longer active.'
        : 'Short code not found in DynamoDB.';

      if (inspectMode) {
        res.status(404).json({
          code,
          statusCode: 404,
          reason,
          headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
          durationMs: outcome.durationMs,
        });
        return;
      }

      res.status(404).send(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Link Not Found</title></head>
  <body style="font-family:system-ui,sans-serif;max-width:480px;margin:96px auto;padding:0 24px;color:#0f172a;">
    <h1 style="font-size:24px;margin-bottom:8px;">404 — ${outcome.expired ? 'Link expired' : 'Link not found'}</h1>
    <p style="color:#475569;line-height:1.5;">${reason}</p>
    <a href="/" style="display:inline-block;margin-top:16px;color:#c2410c;font-weight:600;text-decoration:none;">Return to dashboard</a>
  </body>
</html>`);
      return;
    }

    if (inspectMode) {
      res.status(200).json({
        code,
        statusCode: 302,
        location: outcome.link.destination,
        totalClicks: outcome.link.totalClicks,
        todayClicks: outcome.todayClicks,
        alertTriggered: outcome.alertTriggered,
        threshold: outcome.link.alertThreshold,
        headers: {
          Location: outcome.link.destination,
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
        durationMs: outcome.durationMs,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.redirect(302, outcome.link.destination);
  });

  // -------------------------------------------------------------------------
  // Interactive Test Sandbox & Architecture Inspection Endpoints
  // -------------------------------------------------------------------------
  app.post('/api/simulate/click/:code', (req, res) => {
    const code = req.params.code;
    if (!isValidCode(code)) {
      res.status(400).json({error: 'Invalid short code format.'});
      return;
    }
    const rawCount = Number(req.body?.count ?? 1);
    const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(25, Math.floor(rawCount))) : 1;
    const rawDayOffset = Number(req.body?.dayOffset ?? 0);
    const dayOffset = Number.isFinite(rawDayOffset) ? Math.max(-6, Math.min(0, Math.floor(rawDayOffset))) : 0;

    const outcome = store.recordClick(code, {count, dayOffset});
    if (!outcome.found) {
      res.status(404).json({error: 'Link not found.'});
      return;
    }
    if (outcome.expired) {
      res.status(404).json({error: 'Link is expired and cannot be redirected.'});
      return;
    }

    res.json({
      ...outcome,
      summary: store.getSummary(),
    });
  });

  app.post('/api/cleanup', (_req, res) => {
    const result = store.runCleanup();
    res.json({
      ...result,
      summary: store.getSummary(),
      links: store.listLinks(),
    });
  });

  app.get('/api/events', (_req, res) => {
    res.json(store.getEvents());
  });

  app.get('/api/dynamodb', (_req, res) => {
    res.json({
      tableName: 'url-shortener-table',
      gsiName: 'OwnerIndex (PK: Owner, SK: CreatedAt)',
      records: store.getAllDynamoRecords(),
    });
  });

  app.get('/api/architecture/cognito', (_req, res) => {
    res.json(getCognitoArchitectureSummary());
  });

  app.get('/api/cloudformation/files', (req, res) => {
    const stackName = typeof req.query.stackName === 'string' && /^[a-z0-9-]+$/.test(req.query.stackName)
      ? req.query.stackName
      : 'url-shortener';
    const region = typeof req.query.region === 'string' && /^[a-z0-9-]+$/.test(req.query.region)
      ? req.query.region
      : 'us-east-1';
    const ownerEmail = typeof req.query.ownerEmail === 'string' && req.query.ownerEmail.trim()
      ? req.query.ownerEmail.trim()
      : 'you@example.com';
    const monthlyBudget = Number(req.query.monthlyBudget) || 5;
    const enforceCognitoAuth = req.query.enforceCognitoAuth !== 'false';

    const files = getCloudFormationBundle({
      stackName,
      region,
      ownerEmail,
      monthlyBudget,
      enforceCognitoAuth,
    });

    res.json({files});
  });

  // -------------------------------------------------------------------------
  // Vite Middleware (dev) or Static Dist Serving (prod)
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serverless URL Shortener listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
