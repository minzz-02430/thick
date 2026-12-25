require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');
const env = process.env;
const host = env.DB_HOST?.trim() || 'localhost';
const local = ['localhost', '127.0.0.1', '::1'].includes(host);
const pool = mysql.createPool({
  host, port: Number(env.DB_PORT) || (local ? 3306 : 4000),
  user: env.DB_USER?.trim(), password: env.DB_PASSWORD, database: env.DB_NAME?.trim(),
  ssl: local ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true, verifyIdentity: true },
  waitForConnections: true, connectionLimit: Number(env.DB_CONNECTION_LIMIT) || 4,
  connectTimeout: 10000, enableKeepAlive: true, maxIdle: process.env.NODE_ENV === 'test' ? 4 : 2, idleTimeout: 30000, queueLimit: 50,
});
async function connectDatabase() {
  await pool.query('SELECT 1');
}
module.exports = { pool, connectDatabase };
