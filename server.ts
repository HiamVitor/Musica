import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { ZipArchive } from 'archiver';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import {
  GENRE_CATEGORIES,
  buildFolderRelativePath,
  downloadJobs,
  ensureTrackResolved,
  fetchArtworkBytes,
  fetchTaggedMp3Buffer,
  getFallbackArtwork,
  isValidHttpUrl,
  parseCustomCoverDataUrl,
  queryCatalog,
  sanitizeDownloadFilename,
  sanitizeId,
  sanitizePathSegment,
  searchArtistMp3Tracks,
  searchYouTubeTracks,
  updateJobProgress,
} from './server/audioService.ts';
import type {
  BatchDownloadRequestTrack,
  DurationFilter,
  FailedTrackInfo,
  SortOption,
  TrackSource,
  ZipFolderLayout,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
// Allow up to 6MB JSON body specifically for optional custom cover JPEG/PNG data URL in metadata editor
app.use(express.json({ limit: '6mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

function parseSource(raw: string): TrackSource | null {
  if (raw === 'audius' || raw === 'archive') return raw;
  return null;
}

function parseFolderLayout(raw: unknown): ZipFolderLayout {
  if (raw === 'artist_album' || raw === 'year' || raw === 'genre_artist') return raw;
  return 'genre';
}

app.get('/api/genres', (_req: Request, res: Response) => {
  res.json({ genres: GENRE_CATEGORIES });
});

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  try {
    const query = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 120) : '';
    if (!query) {
      res.json({ tracks: [], total: 0 });
      return;
    }
    const tracks = await searchYouTubeTracks(query, 24);
    res.json({ tracks, total: tracks.length });
  } catch (err) {
    console.error('YouTube route error:', err);
    res.status(502).json({ error: 'Não foi possível buscar no YouTube agora.' });
  }
});

app.get('/api/artists/search', async (req: Request, res: Response) => {
  try {
    const query = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 100) : '';
    if (!query) {
      res.json({ query: '', tracks: [], artists: [], total: 0 });
      return;
    }
    const { tracks, artists } = await searchArtistMp3Tracks(query, 48);
    res.json({ query, tracks, artists, total: tracks.length });
  } catch (err) {
    console.error('Artist MP3 search error:', err);
    res.status(502).json({ error: 'Não foi possível buscar músicas MP3 deste artista agora.' });
  }
});

app.get('/api/catalog', async (req: Request, res: Response) => {
  try {
    const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
    const query = typeof req.query.query === 'string' ? req.query.query.slice(0, 120) : undefined;
    const year = typeof req.query.year === 'string' ? req.query.year : undefined;
    const decade = typeof req.query.decade === 'string' ? req.query.decade : undefined;
    const artist = typeof req.query.artist === 'string' ? req.query.artist.slice(0, 120) : undefined;
    const sourceRaw = typeof req.query.source === 'string' ? req.query.source : 'all';
    const source: 'all' | 'audius' | 'archive' =
      sourceRaw === 'audius' || sourceRaw === 'archive' ? sourceRaw : 'all';
    const durationRaw = typeof req.query.duration === 'string' ? req.query.duration : 'all';
    const validDurations: DurationFilter[] = ['all', 'short', 'medium', 'long'];
    const duration: DurationFilter = validDurations.includes(durationRaw as DurationFilter)
      ? (durationRaw as DurationFilter)
      : 'all';
    const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
    const validSorts: SortOption[] = ['relevance', 'year_desc', 'year_asc', 'duration_desc', 'artist_asc'];
    const sort: SortOption = validSorts.includes(sortRaw as SortOption) ? (sortRaw as SortOption) : 'relevance';
    const offset = typeof req.query.offset === 'string' ? parseInt(req.query.offset, 10) || 0 : 0;

    const { tracks, hasMore } = await queryCatalog({
      genre,
      query,
      year,
      decade,
      artist,
      source,
      duration,
      sort,
      offset,
    });

    const artists = Array.from(new Set(tracks.map((t) => t.artist))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );
    const years = Array.from(
      new Set(tracks.map((t) => t.year).filter((y): y is number => typeof y === 'number'))
    ).sort((a, b) => b - a);
    const genresFound = Array.from(new Set(tracks.map((t) => t.genre))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );

    res.json({
      tracks,
      facets: { artists, years, genres: genresFound },
      total: tracks.length,
      hasMore,
      offset,
    });
  } catch (err) {
    console.error('Catalog fetch error:', err);
    res.status(502).json({ error: 'Não foi possível carregar o catálogo musical agora. Tente novamente.' });
  }
});

app.get('/api/artwork/:source/:id', async (req: Request, res: Response) => {
  try {
    const source = parseSource(String(req.params.source));
    const id = sanitizeId(String(req.params.id));
    if (!source || !id) {
      res.status(400).end();
      return;
    }

    const entry = await ensureTrackResolved(source, id);
    const artUrl = entry?.artworkThumbUrl || entry?.artworkHighUrl || null;
    let buf = await fetchArtworkBytes(artUrl);
    if (!buf) buf = getFallbackArtwork();
    if (!buf) {
      res.status(404).end();
      return;
    }

    let contentType = 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50) contentType = 'image/png';
    else if (buf[0] === 0x52 && buf[1] === 0x49) contentType = 'image/webp';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(404).end();
  }
});

app.get('/api/stream/:source/:id', async (req: Request, res: Response) => {
  try {
    const source = parseSource(String(req.params.source));
    const id = sanitizeId(String(req.params.id));
    if (!source || !id) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }

    const archiveFileHint =
      typeof req.query.file === 'string' ? req.query.file.slice(0, 200) : undefined;
    const entry = await ensureTrackResolved(source, id, archiveFileHint);
    if (!entry || !isValidHttpUrl(entry.streamUrl)) {
      res.status(404).json({ error: 'Faixa não encontrada.' });
      return;
    }

    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string') {
      headers.Range = req.headers.range;
    }

    const upstream = await fetch(entry.streamUrl, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.status(502).json({ error: 'Áudio indisponível no servidor de origem.' });
      return;
    }

    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (!upstream.body) {
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    req.on('close', () => {
      reader.cancel().catch(() => {});
    });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.writableEnded) res.write(Buffer.from(value));
      else break;
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      console.error('Stream error:', err);
      res.status(502).json({ error: 'Falha ao reproduzir a faixa.' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// Single MP3 Download (GET — quick download)
app.get('/api/download/track/:source/:id', async (req: Request, res: Response) => {
  try {
    const source = parseSource(String(req.params.source));
    const id = sanitizeId(String(req.params.id));
    if (!source || !id) {
      res.status(400).json({ error: 'Faixa inválida.' });
      return;
    }

    const yearRaw = typeof req.query.year === 'string' ? parseInt(req.query.year, 10) : NaN;
    const archiveFile =
      typeof req.query.file === 'string' ? req.query.file.slice(0, 200) : undefined;
    const result = await fetchTaggedMp3Buffer(source, id, {
      title: typeof req.query.title === 'string' ? req.query.title.slice(0, 150) : undefined,
      artist: typeof req.query.artist === 'string' ? req.query.artist.slice(0, 120) : undefined,
      genre: typeof req.query.genre === 'string' ? req.query.genre.slice(0, 80) : undefined,
      album: typeof req.query.album === 'string' ? req.query.album.slice(0, 150) : undefined,
      year: !Number.isNaN(yearRaw) && yearRaw >= 1900 && yearRaw <= 2030 ? yearRaw : undefined,
      archiveFile,
    });

    if (!result) {
      res.status(502).json({ error: 'Não foi possível preparar o arquivo MP3 desta faixa.' });
      return;
    }

    const asciiFallback = result.filename.replace(/[^\x20-\x7E]/g, '_');
    const utf8Encoded = encodeURIComponent(result.filename);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`
    );
    res.send(result.buffer);
  } catch (err) {
    console.error('Single download error:', err);
    res.status(502).json({ error: 'Erro ao baixar a música com capa embutida.' });
  }
});

// Single MP3 Download with custom metadata & optional uploaded album cover (POST)
app.post('/api/download/track-custom', async (req: Request, res: Response) => {
  try {
    const source = parseSource(String(req.body?.source || ''));
    const id = sanitizeId(String(req.body?.id || ''));
    if (!source || !id) {
      res.status(400).json({ error: 'Identificador da música inválido.' });
      return;
    }

    const customCoverBuffer = parseCustomCoverDataUrl(req.body?.customCoverDataUrl);
    const rawYear = Number(req.body?.year);
    const year = Number.isInteger(rawYear) && rawYear >= 1900 && rawYear <= 2030 ? rawYear : null;

    const result = await fetchTaggedMp3Buffer(source, id, {
      title: typeof req.body?.title === 'string' ? req.body.title.slice(0, 150) : undefined,
      artist: typeof req.body?.artist === 'string' ? req.body.artist.slice(0, 120) : undefined,
      album: typeof req.body?.album === 'string' ? req.body.album.slice(0, 150) : undefined,
      genre: typeof req.body?.genre === 'string' ? req.body.genre.slice(0, 80) : undefined,
      year,
      archiveFile: typeof req.body?.archiveFile === 'string' ? req.body.archiveFile.slice(0, 200) : undefined,
      customCoverBuffer,
    });

    if (!result) {
      res.status(502).json({ error: 'Não foi possível preparar o MP3 personalizado.' });
      return;
    }

    const asciiFallback = result.filename.replace(/[^\x20-\x7E]/g, '_');
    const utf8Encoded = encodeURIComponent(result.filename);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`
    );
    res.send(result.buffer);
  } catch (err) {
    console.error('Custom track download error:', err);
    res.status(502).json({ error: 'Erro ao gravar metadados personalizados no MP3.' });
  }
});

app.get('/api/download/progress/:jobId', (req: Request, res: Response) => {
  const jobId = sanitizeId(String(req.params.jobId));
  if (!jobId) {
    res.status(400).json({ error: 'Job inválido.' });
    return;
  }
  const job = downloadJobs.get(jobId);
  if (!job) {
    res.status(404).json({ error: 'Tarefa não encontrada.' });
    return;
  }
  res.json(job);
});

app.post('/api/download/batch', async (req: Request, res: Response) => {
  const rawTracks: unknown = req.body?.tracks;
  const rawArchiveName =
    typeof req.body?.archiveName === 'string' ? req.body.archiveName : 'Acervo_Sonoro_Playlist';
  const rawJobId = typeof req.body?.jobId === 'string' ? sanitizeId(req.body.jobId) : null;
  const folderLayout = parseFolderLayout(req.body?.folderLayout);
  const includeM3u = req.body?.includeM3u !== false;

  if (!Array.isArray(rawTracks) || rawTracks.length === 0) {
    res.status(400).json({ error: 'Selecione pelo menos uma música para download.' });
    return;
  }

  const MAX_BATCH = 35;
  const tracks: BatchDownloadRequestTrack[] = [];
  for (const item of rawTracks.slice(0, MAX_BATCH)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const source = parseSource(String(obj.source || ''));
    const id = sanitizeId(String(obj.id || ''));
    if (!source || !id) continue;
    tracks.push({
      id,
      source,
      title: typeof obj.title === 'string' ? obj.title.slice(0, 150) : undefined,
      artist: typeof obj.artist === 'string' ? obj.artist.slice(0, 120) : undefined,
      album: typeof obj.album === 'string' ? obj.album.slice(0, 150) : undefined,
      genre: typeof obj.genre === 'string' ? obj.genre.slice(0, 80) : undefined,
      year: typeof obj.year === 'number' && obj.year >= 1900 && obj.year <= 2030 ? obj.year : null,
      archiveFile: typeof obj.archiveFile === 'string' ? obj.archiveFile.slice(0, 200) : undefined,
    });
  }

  if (tracks.length === 0) {
    res.status(400).json({ error: 'Nenhuma faixa válida encontrada na seleção.' });
    return;
  }

  const rootFolder = sanitizePathSegment(rawArchiveName, 'Playlist');
  const zipFilename = `${sanitizeDownloadFilename(rawArchiveName)}.zip`;

  const progressObj = {
    jobId: rawJobId || `job_${Date.now()}`,
    status: 'preparing' as 'preparing' | 'processing' | 'packaging' | 'done' | 'error',
    total: tracks.length,
    completed: 0,
    currentTrack: 'Preparando arquivos...',
    currentGenre: '',
    succeeded: 0,
    failed: 0,
    failedTracks: [] as FailedTrackInfo[],
    updatedAt: Date.now(),
  };

  if (rawJobId) updateJobProgress(progressObj);

  const asciiZip = zipFilename.replace(/[^\x20-\x7E]/g, '_');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiZip}"; filename*=UTF-8''${encodeURIComponent(zipFilename)}`
  );

  const archive = new ZipArchive({ zlib: { level: 0 } });
  archive.on('error', (err) => {
    console.error('ZipArchive error:', err);
    if (rawJobId) {
      updateJobProgress({ ...progressObj, status: 'error', error: 'Erro ao empacotar o arquivo ZIP.' });
    }
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });

  archive.pipe(res);

  const usedPaths = new Set<string>();
  const m3uLines: string[] = ['#EXTM3U'];
  const indexLines: string[] = [
    `Acervo Sonoro — Pacote de Músicas Originais em MP3`,
    `Coleção: ${rootFolder}`,
    `Estrutura: ${folderLayout}`,
    `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
    `Total solicitado: ${tracks.length}`,
    ``,
  ];

  const BATCH_CONCURRENCY = 2;
  let aborted = false;
  req.on('close', () => {
    if (!res.writableEnded) aborted = true;
  });

  progressObj.status = 'processing';

  for (let i = 0; i < tracks.length; i += BATCH_CONCURRENCY) {
    if (aborted) break;
    const slice = tracks.slice(i, i + BATCH_CONCURRENCY);

    const results = await Promise.all(
      slice.map(async (item) => {
        try {
          if (rawJobId) {
            progressObj.currentTrack = `${item.artist || ''} — ${item.title || item.id}`.replace(/^ — /, '');
            progressObj.currentGenre = item.genre || 'Geral';
            updateJobProgress(progressObj);
          }

          const tagged = await fetchTaggedMp3Buffer(item.source, item.id, {
            title: item.title,
            artist: item.artist,
            album: item.album || rootFolder,
            genre: item.genre,
            year: item.year,
            archiveFile: item.archiveFile,
          });
          return { item, tagged };
        } catch {
          return { item, tagged: null };
        }
      })
    );

    for (const { item, tagged } of results) {
      progressObj.completed += 1;
      if (!tagged) {
        progressObj.failed += 1;
        progressObj.failedTracks.push({
          id: item.id,
          source: item.source,
          title: item.title || item.id,
          artist: item.artist || 'Desconhecido',
          genre: item.genre || 'Geral',
        });
        indexLines.push(`[FALHA] ${item.artist || ''} - ${item.title || item.id}`);
        continue;
      }

      progressObj.succeeded += 1;
      const folderSubPath = buildFolderRelativePath(folderLayout, {
        genre: tagged.genre,
        artist: tagged.artist,
        album: tagged.album,
        year: tagged.year,
      });

      let relPath = `${folderSubPath}/${tagged.filename}`;
      let entryPath = `${rootFolder}/${relPath}`;
      let suffix = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        const baseName = tagged.filename.replace(/\.mp3$/i, '');
        relPath = `${folderSubPath}/${baseName} (${suffix}).mp3`;
        entryPath = `${rootFolder}/${relPath}`;
        suffix += 1;
      }
      usedPaths.add(entryPath.toLowerCase());

      archive.append(tagged.buffer, { name: entryPath });
      m3uLines.push(`#EXTINF:${Math.round(tagged.duration || 0)},${tagged.artist} - ${tagged.title}`);
      m3uLines.push(relPath);
      const yrLabel = tagged.year ? ` (${tagged.year})` : '';
      indexLines.push(`[OK] ${relPath}${yrLabel}`);
    }

    if (rawJobId) updateJobProgress(progressObj);
  }

  indexLines.push(
    '',
    `Resumo: ${progressObj.succeeded} faixa(s) incluída(s), ${progressObj.failed} indisponível(is).`
  );
  archive.append(Buffer.from(indexLines.join('\n'), 'utf-8'), { name: `${rootFolder}/indice.txt` });

  if (includeM3u && m3uLines.length > 1) {
    archive.append(Buffer.from(m3uLines.join('\n') + '\n', 'utf-8'), {
      name: `${rootFolder}/${sanitizeDownloadFilename(rawArchiveName)}.m3u8`,
    });
  }

  if (rawJobId) {
    progressObj.status = 'packaging';
    progressObj.currentTrack = 'Finalizando pacote ZIP...';
    updateJobProgress(progressObj);
  }

  await archive.finalize();

  if (rawJobId) {
    progressObj.status = 'done';
    progressObj.currentTrack = 'Download concluído!';
    updateJobProgress(progressObj);
  }
});

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Acervo Sonoro server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
