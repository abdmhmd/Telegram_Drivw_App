import './loadEnv.js';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import { fileURLToPath } from 'url';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import fileRoutes from './routes/files.js';
import folderRoutes from './routes/folders.js';
import shareRoutes from './routes/shares.js';
import { query, initializeDatabase, testDatabaseConnection } from './config/database.js';
import logger from './config/logger.js';
import telegramService from './services/telegram.js';

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception:', err);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection:', reason);
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = parseInt(process.env.EXPOSE_PORT || process.env.PORT, 10) || 5000; // LOCALHOST-ONLY: default port 5000 for local dev
const HOST = '0.0.0.0';

// CORS: strictly allow only explicit origins. Fallback is localhost dev only; no wildcard.
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Non-browser clients send no Origin header; allow those, plus allowlisted origins only.
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
};

logger.info(`CORS allowed origins: ${allowedOrigins.join(', ')}`);
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());
app.use(morgan('dev'));

app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/folders', folderRoutes);
app.use('/api/shares', shareRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(errorHandler);

async function loadSessions() {
  const sessions = await query('SELECT * FROM sessions');
  for (const session of sessions) {
    try {
      await telegramService.loadSession(session.user_phone, session.session_string, session.api_id, session.api_hash);
      logger.info(`Session loadedd   for ${session.user_phone}`);
    } catch (err) {
      logger.warn(`Failed to load session for ${session.user_phone}: ${err.message}`);
    }
  }
  logger.info(`Loaded ${sessions.length} session(s)`);
}

async function waitForDatabase(attempts = 5, delayMs = 5000) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const connected = await testDatabaseConnection();
    if (connected) return true;
    logger.error(`Database connection attempt ${attempt}/${attempts} failed. Retrying in ${delayMs / 1000}s...`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  logger.error('Fatal: Cannot connect to database after multiple attempts. Exiting.');
  return false;
}

async function start() {
  logger.info('Starting server...');

  const connected = await waitForDatabase();
  if (!connected) {
    process.exit(1);
  }

  await initializeDatabase();
  await loadSessions();

  const server = app.listen(PORT, HOST, () => {
    logger.info(`Server running on http://${HOST}:${PORT}`);
  });

  // Large uploads (up to 2GB) can take longer than Node's default request timeout.
  // Disable it so big streams are not aborted mid-transfer.
  server.requestTimeout = 0;
  server.timeout = 0;
  server.keepAliveTimeout = 65000;
}

start();
