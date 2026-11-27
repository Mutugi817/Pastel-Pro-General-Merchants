import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { pool } from './db/pool.js';
import authRoutes from './modules/auth/routes.js';
import productRoutes from './modules/products/routes.js';
import categoryRoutes from './modules/categories/routes.js';
import categoryManagementRoutes from './modules/categories/management.js';
import marketingRoutes from './modules/marketing/routes.js';
import socialPosterRoutes from './modules/marketing/socialPosterRoutes.js';
import settingsRoutes from './modules/settings/routes.js';
import analyticsRoutes from './modules/analytics/routes.js';
import inquiryRoutes from './modules/inquiries/routes.js';
import documentRoutes from './modules/documents/routes.js';
import productManagementRoutes from './modules/products/management.js';
import aiRoutes from './modules/ai/routes.js';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { renderErrorPage, requestWantsHtml } from './utils/error-page.js';
import { getStorageInfo } from './utils/storage.js';

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in production.');

const app = Fastify({ logger: { level: process.env.NODE_ENV === 'production' ? 'info' : 'debug' }, bodyLimit: 2_000_000 });
app.log.info({ storage: getStorageInfo() }, 'Image storage provider selected');
app.decorate('pg', pool);
await app.register(cors, { origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((item) => item.trim()) });
await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 20, fields: 10 } });
const uploadRoot = path.resolve(process.env.UPLOAD_DIR || 'uploads');
await mkdir(uploadRoot, { recursive: true });
await app.register(fastifyStatic, { root: uploadRoot, prefix: '/uploads/', decorateReply: false });
await app.register(helmet, { contentSecurityPolicy: false });
await app.register(rateLimit, { max: 500, timeWindow: '5 minutes' });
await app.register(jwt, { secret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'development-only-secret-change-me') });
// Direct browser requests receive a designed HTML page, while fetch/API clients
// receive a predictable JSON shape for inline validation and error messages.
app.addHook('onSend', async (request, reply, payload) => {
  if (reply.statusCode < 400 || !requestWantsHtml(request)) return payload;
  const contentType = String(reply.getHeader('content-type') || '');
  if (!contentType.includes('application/json')) return payload;
  let data = {};
  try { data = JSON.parse(Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload || '{}')); } catch { /* Keep a safe generic error. */ }
  const status = reply.statusCode;
  const message = status < 500 ? (data.error || data.message || 'The requested resource could not be found.') : 'Our team has been notified. Please try again in a moment.';
  reply.type('text/html; charset=utf-8');
  return renderErrorPage({ status, message, requestId: request.id });
});

app.setNotFoundHandler((request, reply) => {
  const status = 404;
  if (requestWantsHtml(request)) {
    return reply.code(status).type('text/html; charset=utf-8').send(renderErrorPage({ status, requestId: request.id }));
  }
  return reply.code(status).send({ statusCode: status, error: 'Not Found', message: 'The requested API endpoint does not exist.' });
});

app.setErrorHandler((error, request, reply) => {
  request.log.error(error);
  const status = Number(error.statusCode) >= 400 && Number(error.statusCode) <= 599 ? Number(error.statusCode) : 500;
  if (requestWantsHtml(request)) {
    return reply.code(status).type('text/html; charset=utf-8').send(renderErrorPage({ status, requestId: request.id }));
  }
  const message = status >= 500 ? 'An unexpected server error occurred. Please try again.' : error.message;
  return reply.code(status).send({ statusCode: status, error: message, requestId: request.id });
});

app.decorate('authenticate', async (request, reply) => {
  try { await request.jwtVerify(); }
  catch { return reply.code(401).send({ error: 'Authentication required.' }); }
});
app.get('/api/health', async () => ({ status: 'ok', service: 'pastel-pro-merchants-api', version: '5.9.4', storage: getStorageInfo() }));
for (const register of [authRoutes, productRoutes, categoryRoutes, categoryManagementRoutes, settingsRoutes, analyticsRoutes, inquiryRoutes, documentRoutes, productManagementRoutes, aiRoutes, marketingRoutes]) await app.register(register);
await app.register(socialPosterRoutes, { authenticateAdmin: [app.authenticate] });
const close = async () => { await app.close(); await pool.end(); };
process.on('SIGINT', close);
process.on('SIGTERM', close);
try { await app.listen({ port: Number(process.env.PORT || 3000), host: process.env.HOST || '0.0.0.0' }); }
catch (error) { app.log.error(error); process.exit(1); }
