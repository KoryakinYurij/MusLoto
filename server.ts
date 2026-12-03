import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  createDefaultGameState,
  createDefaultShowConfig,
  type DisplaySnapshot,
  type GameState,
  type ShowConfig,
  type SyncMessage,
} from './src/types/show.ts';
import { parseMdCueSheet } from './src/utils/mdParser.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const SHOW_PATH = path.join(DATA_DIR, 'show.json');
const GAME_STATE_PATH = path.join(DATA_DIR, 'game-state.json');
const MEDIA_DIR = path.join(ROOT_DIR, 'media');
const THEME_DIR = path.join(ROOT_DIR, 'theme');

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.lrc': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function ensureDirectories() {
  for (const dir of [
    DATA_DIR,
    BACKUPS_DIR,
    path.join(MEDIA_DIR, 'songs'),
    path.join(MEDIA_DIR, 'background'),
    path.join(MEDIA_DIR, 'jingles'),
    path.join(MEDIA_DIR, 'lyrics'),
    THEME_DIR,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Strictly confine resolved filesystem paths inside baseDir to prevent path traversal.
 */
function resolveConfinedPath(baseDir: string, relativePath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relativePath);
  } catch {
    return null;
  }
  const normalizedBase = path.resolve(baseDir);
  const candidate = path.resolve(normalizedBase, decoded.replace(/^\/+/, ''));
  if (candidate !== normalizedBase && !candidate.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return candidate;
}

/**
 * Atomic JSON persistence via temp file + rename so crashes never corrupt show.json.
 */
function atomicWriteJson(targetPath: string, payload: unknown) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(payload, null, 2), 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

function createRotatingBackup(show: ShowConfig) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(BACKUPS_DIR, `show.backup-${stamp}.json`);
  atomicWriteJson(backupPath, show);

  const backups = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith('show.backup-') && f.endsWith('.json'))
    .sort();
  while (backups.length > 20) {
    const oldest = backups.shift();
    if (oldest) {
      fs.unlinkSync(path.join(BACKUPS_DIR, oldest));
    }
  }
}

function annotateFilePresence(show: ShowConfig): ShowConfig {
  const songs = show.songs.map((s) => {
    const full = s.file ? resolveConfinedPath(path.join(MEDIA_DIR, 'songs'), s.file) : null;
    return { ...s, fileExists: Boolean(full && fs.existsSync(full)) };
  });
  const background = show.background.map((b) => {
    const full = b.file ? resolveConfinedPath(path.join(MEDIA_DIR, 'background'), b.file) : null;
    return { ...b, fileExists: Boolean(full && fs.existsSync(full)) };
  });
  const jingles = show.jingles.map((j) => {
    const full = j.file ? resolveConfinedPath(path.join(MEDIA_DIR, 'jingles'), j.file) : null;
    return { ...j, fileExists: Boolean(full && fs.existsSync(full)) };
  });
  return { ...show, songs, background, jingles };
}

let cachedShow: ShowConfig | null = null;

function loadShowConfig(refreshPresence = true): ShowConfig {
  if (!cachedShow) {
    if (!fs.existsSync(SHOW_PATH)) {
      const initial = createDefaultShowConfig();
      atomicWriteJson(SHOW_PATH, initial);
      cachedShow = annotateFilePresence(initial);
      return cachedShow;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(SHOW_PATH, 'utf8')) as ShowConfig;
      cachedShow = annotateFilePresence(parsed);
      return cachedShow;
    } catch {
      const fallback = createDefaultShowConfig();
      cachedShow = annotateFilePresence(fallback);
      return cachedShow;
    }
  }
  if (refreshPresence) {
    cachedShow = annotateFilePresence(cachedShow);
  }
  return cachedShow;
}

function loadGameState(): GameState {
  if (!fs.existsSync(GAME_STATE_PATH)) {
    const initial = createDefaultGameState();
    atomicWriteJson(GAME_STATE_PATH, initial);
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(GAME_STATE_PATH, 'utf8')) as GameState;
  } catch {
    return createDefaultGameState();
  }
}

function isValidShowConfig(body: unknown): body is ShowConfig {
  if (!body || typeof body !== 'object') return false;
  const obj = body as Record<string, unknown>;
  if (!Array.isArray(obj.songs) || obj.songs.length !== 90) return false;
  for (const s of obj.songs) {
    if (!s || typeof s !== 'object') return false;
    const item = s as Record<string, unknown>;
    if (typeof item.n !== 'number' || !Number.isInteger(item.n) || item.n < 1 || item.n > 90) return false;
    if (typeof item.title !== 'string' || typeof item.artist !== 'string') return false;
    if (item.cue !== null && (typeof item.cue !== 'number' || !Number.isFinite(item.cue) || item.cue < 0)) return false;
    if (typeof item.gainDb !== 'number' || !Number.isFinite(item.gainDb)) return false;
    if (item.file !== null && typeof item.file !== 'string') return false;
  }
  if (!Array.isArray(obj.background) || !Array.isArray(obj.jingles)) return false;
  if (!obj.timings || typeof obj.timings !== 'object') return false;
  if (!obj.behavior || typeof obj.behavior !== 'object') return false;
  return true;
}

function isValidGameState(body: unknown): body is GameState {
  if (!body || typeof body !== 'object') return false;
  const obj = body as Record<string, unknown>;
  if (
    typeof obj.gameId !== 'string' ||
    typeof obj.seq !== 'number' ||
    !Number.isFinite(obj.seq) ||
    !Array.isArray(obj.calledOrder) ||
    typeof obj.playbackPhase !== 'string'
  ) {
    return false;
  }
  for (const entry of obj.calledOrder) {
    if (!entry || typeof entry !== 'object') return false;
    const e = entry as Record<string, unknown>;
    if (typeof e.n !== 'number' || !Number.isInteger(e.n) || e.n < 1 || e.n > 90) return false;
  }
  return true;
}

function isValidSnapshot(snap: unknown): snap is DisplaySnapshot {
  if (!snap || typeof snap !== 'object') return false;
  const obj = snap as Record<string, unknown>;
  return (
    typeof obj.seq === 'number' &&
    typeof obj.gameId === 'string' &&
    Array.isArray(obj.calledNumbers) &&
    typeof obj.playbackPhase === 'string'
  );
}

/**
 * Stream local media files with strict HTTP Range (206 / 416) support required for HTMLAudioElement seeking.
 */
function serveFileWithRange(req: express.Request, res: express.Response, filePath: string) {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
  } catch {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
  const fileSize = stat.size;
  const etag = `W/"${fileSize}-${Math.floor(stat.mtimeMs)}"`;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', contentType);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');

  const rangeHeader = req.headers.range;
  if (!rangeHeader) {
    res.status(200);
    res.setHeader('Content-Length', String(fileSize));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => {
      stream.destroy();
    });
    stream.pipe(res);
    return;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    return;
  }

  let start = match[1] ? Number(match[1]) : 0;
  let end = match[2] ? Number(match[2]) : fileSize - 1;

  if (!match[1] && match[2]) {
    // Suffix byte range: bytes=-500
    const suffixLength = Number(match[2]);
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end >= fileSize ||
    start > end
  ) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    return;
  }

  const chunkSize = end - start + 1;
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
  res.setHeader('Content-Length', String(chunkSize));

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const rangeStream = fs.createReadStream(filePath, { start, end });
  rangeStream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  res.on('close', () => {
    rangeStream.destroy();
  });
  rangeStream.pipe(res);
}

function buildSnapshotFromDisk(): DisplaySnapshot {
  const show = loadShowConfig(false);
  const game = loadGameState();
  const activeSongEntry =
    game.activeSongNumber !== null
      ? show.songs.find((s) => s.n === game.activeSongNumber) ?? null
      : null;

  return {
    seq: game.seq,
    gameId: game.gameId,
    calledNumbers: game.calledOrder.map((c) => c.n),
    lastCalledNumber: game.lastCalledNumber,
    activeSong: activeSongEntry
      ? {
          n: activeSongEntry.n,
          artist: activeSongEntry.artist,
          title: activeSongEntry.title,
          displayLabel: activeSongEntry.artist
            ? `${activeSongEntry.artist} — ${activeSongEntry.title}`
            : activeSongEntry.title,
        }
      : null,
    playbackPhase: game.playbackPhase,
    showTitlesOnDisplay: game.showTitlesOnDisplay,
    bannerVisible: game.playbackPhase === 'song' && activeSongEntry !== null,
    updatedAt: game.updatedAt,
  };
}

function checkFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  ensureDirectories();

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  let latestSnapshot: DisplaySnapshot = buildSnapshotFromDisk();
  const displaySockets = new WeakSet<WebSocket>();

  function broadcastWs(message: SyncMessage, exclude?: WebSocket) {
    const raw = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'STATE_SNAPSHOT', snapshot: latestSnapshot } satisfies SyncMessage));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as SyncMessage;
        if (msg.type === 'DISPLAY_HELLO') {
          displaySockets.add(ws);
          ws.send(JSON.stringify({ type: 'STATE_SNAPSHOT', snapshot: latestSnapshot } satisfies SyncMessage));
          return;
        }
        // Display clients are strictly read-only and cannot overwrite live show state
        if (displaySockets.has(ws)) {
          return;
        }
        if (msg.type === 'STATE_SNAPSHOT' && isValidSnapshot(msg.snapshot)) {
          if (msg.snapshot.seq >= latestSnapshot.seq || msg.snapshot.gameId !== latestSnapshot.gameId) {
            latestSnapshot = msg.snapshot;
          }
          broadcastWs(msg, ws);
        } else if (msg.type === 'EQ_FRAME' && Array.isArray(msg.bands)) {
          broadcastWs(msg, ws);
        } else if (msg.type === 'SHOW_UPDATED') {
          broadcastWs(msg, ws);
        }
      } catch {
        // Ignore malformed WS packets
      }
    });
  });

  // Health & capabilities
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: IS_PROD ? 'production' : 'development',
      ffmpegAvailable: checkFfmpeg(),
      wsClients: wss.clients.size,
    });
  });

  // Show configuration
  app.get('/api/show', (_req, res) => {
    res.json(loadShowConfig());
  });

  app.post('/api/show', (req, res) => {
    if (!isValidShowConfig(req.body)) {
      res.status(400).json({ error: 'Некорректная структура конфигурации шоу (ожидается 90 песен)' });
      return;
    }
    const existing = fs.existsSync(SHOW_PATH) ? loadShowConfig() : null;
    if (existing) {
      createRotatingBackup(existing);
    }
    const updated: ShowConfig = {
      ...req.body,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(SHOW_PATH, updated);
    cachedShow = annotateFilePresence(updated);
    broadcastWs({ type: 'SHOW_UPDATED', updatedAt: updated.updatedAt });
    res.json(cachedShow);
  });

  // Game state
  app.get('/api/game-state', (_req, res) => {
    res.json(loadGameState());
  });

  app.post('/api/game-state', (req, res) => {
    if (!isValidGameState(req.body)) {
      res.status(400).json({ error: 'Некорректная структура состояния игры' });
      return;
    }
    const updated: GameState = {
      ...req.body,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(GAME_STATE_PATH, updated);
    latestSnapshot = buildSnapshotFromDisk();
    broadcastWs({ type: 'STATE_SNAPSHOT', snapshot: latestSnapshot });
    res.json(updated);
  });

  // Import MD cue sheet directly from console UI
  app.post('/api/import-md', (req, res) => {
    const markdown = typeof req.body?.markdown === 'string' ? req.body.markdown : '';
    const overwriteCues = Boolean(req.body?.overwriteCues);
    if (!markdown.trim()) {
      res.status(400).json({ error: 'Передан пустой текст MD-файла' });
      return;
    }

    const report = parseMdCueSheet(markdown);
    const show = loadShowConfig();
    createRotatingBackup(show);

    let updatedCount = 0;
    for (const item of report.parsed) {
      const slot = show.songs.find((s) => s.n === item.n);
      if (!slot) continue;
      slot.artist = item.artist;
      slot.title = item.title;
      if (overwriteCues || slot.cue === null) {
        slot.cue = item.cue;
      }
      updatedCount++;
    }

    show.updatedAt = new Date().toISOString();
    atomicWriteJson(SHOW_PATH, show);
    cachedShow = annotateFilePresence(show);
    broadcastWs({ type: 'SHOW_UPDATED', updatedAt: show.updatedAt });

    res.json({
      updatedCount,
      report,
      show: cachedShow,
    });
  });

  // Media directory inventory
  app.get('/api/media-inventory', (_req, res) => {
    const list = (sub: string) => {
      const dir = path.join(MEDIA_DIR, sub);
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((f) => !f.startsWith('.'))
        .sort();
    };
    res.json({
      songs: list('songs'),
      background: list('background'),
      jingles: list('jingles'),
      lyrics: list('lyrics'),
    });
  });

  // Active theme JSON
  app.get('/api/theme', (_req, res) => {
    const themePath = path.join(THEME_DIR, 'theme.json');
    if (fs.existsSync(themePath)) {
      try {
        res.json(JSON.parse(fs.readFileSync(themePath, 'utf8')));
        return;
      } catch {
        // fallback below
      }
    }
    res.status(404).json({ error: 'theme.json not found' });
  });

  // Stream media files with HTTP Range support and strict path confinement
  app.get('/media/*', (req, res) => {
    const rel = (req.params as Record<string, string>)[0] ?? '';
    const resolved = resolveConfinedPath(MEDIA_DIR, rel);
    if (!resolved) {
      res.status(403).json({ error: 'Forbidden path' });
      return;
    }
    serveFileWithRange(req, res, resolved);
  });

  app.head('/media/*', (req, res) => {
    const rel = (req.params as Record<string, string>)[0] ?? '';
    const resolved = resolveConfinedPath(MEDIA_DIR, rel);
    if (!resolved) {
      res.status(403).end();
      return;
    }
    serveFileWithRange(req, res, resolved);
  });

  // Serve theme assets with strict path confinement
  app.get('/theme/*', (req, res) => {
    const rel = (req.params as Record<string, string>)[0] ?? '';
    const resolved = resolveConfinedPath(THEME_DIR, rel);
    if (!resolved) {
      res.status(403).json({ error: 'Forbidden path' });
      return;
    }
    serveFileWithRange(req, res, resolved);
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Музыкальное лото] Сервер запущен: http://localhost:${PORT}/console`);
    console.log(`[Музыкальное лото] Табло зрителей:  http://localhost:${PORT}/display`);
  });
}

startServer().catch((err) => {
  console.error('Ошибка запуска сервера:', err);
  process.exit(1);
});
