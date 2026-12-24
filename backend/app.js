require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const { connectDatabase, pool } = require('./src/config/db');
const authRoutes = require('./src/modules/auth/authRoutes');
const reportRoutes = require('./src/modules/reports/reportRoutes');
const salesRoutes = require('./src/modules/sales/salesRoutes');
const financeRoutes = require('./src/modules/finance/financeRoutes');
const supportRoutes = require('./src/modules/support/supportRoutes');
const platformRoutes = require('./src/modules/platform/platformRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
const origins = (process.env.CORS_ORIGIN || 'https://thick-gold.vercel.app')
  .split(',').map(origin => origin.trim().replace(/\/+$/, '')).filter(Boolean);
app.use(cors({ origin: origins, credentials: true }));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/sales', salesRoutes);
app.use('/api/v1/finance', financeRoutes);
app.use('/api/v1/support', supportRoutes);

app.get('/api/v1', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Hòa Ma Toán API v1',
    endpoints: {
      health: '/api/v1/health',
      ready: '/api/v1/ready',
      auth: '/api/v1/auth',
      reports: '/api/v1/reports',
      sales: '/api/v1/sales',
      finance: '/api/v1/finance',
      support: '/api/v1/support',
    },
  });
});

app.get('/api/v1/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'API is running',
  });
});

app.get('/api/v1/ready', async (_req, res) => {
  try {
    if (!process.env.JWT_SECRET) throw new Error('Missing JWT configuration');
    const [[result]] = await pool.query(
      'SELECT DATABASE() AS db, VERSION() AS engine, EXISTS(SELECT id, username, branch, status, token_version, must_change_password FROM users LIMIT 1) AS initialized, (SELECT revision FROM crm_workspace WHERE id=1) AS revision'
    );
    if (result.revision == null || result.db !== process.env.DB_NAME?.trim() || (process.env.VERCEL && !/tidb/i.test(result.engine))) {
      throw new Error('Unexpected database');
    }
    return res.json({ status: 'OK', database: 'connected' });
  } catch (error) {
    console.error('Database readiness failed', error.code || 'CONFIG');
    return res.status(503).json({ status: 'unavailable' });
  }
});

// Mount sau /api/v1 và /health vì mọi route trong này đều yêu cầu đăng nhập.
app.use('/api/v1/crm', require('./src/crm/routes'));
app.use('/api/v1', platformRoutes);

app.get('/', (_req, res) => res.redirect(302, '/api/v1'));

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600
    ? err.statusCode
    : Number.isInteger(err.status) && err.status >= 400 && err.status < 600
      ? err.status
      : 500;

  if (statusCode >= 500) console.error('Request failed', req.method, req.path, err.code || err.name, err.errno);

  return res.status(statusCode).json({
    status: 'error',
    message: statusCode >= 500 ? 'Internal server error' : err.message,
  });
});

async function startServer() {
  let startupStep = 'database';

  try {
    await connectDatabase();

    startupStep = 'http server';
    await new Promise((resolve, reject) => {
      const server = app.listen(PORT);
      server.once('error', reject);
      server.once('listening', () => {
        server.removeListener('error', reject);
        resolve();
      });
    });

    console.log(`Backend is running at http://localhost:${PORT}`);
  } catch (error) {
    if (startupStep === 'database') {
      console.error('[CRITICAL] Kết nối cơ sở dữ liệu thất bại!', error);
    } else {
      console.error('[CRITICAL] Khởi động HTTP server thất bại!', error);
    }

    process.exit(1);
  }
}

if (require.main === module && !process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  startServer();
}

module.exports = app;
