import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import { crearBaseDatos } from './db/sqlite.js';
import finanzasRoutes from './routes/finanzas.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function buildApp({ dbPath, logger = true } = {}) {
  const fastify = Fastify({ logger, bodyLimit: 5 * 1024 * 1024 });
  const db = crearBaseDatos(dbPath);

  fastify.decorate('db', db);
  fastify.addHook('onClose', async () => {
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await fastify.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  fastify.get('/health', async () => ({
    status: 'OK',
    mode: 'local-sqlite',
    time: new Date().toISOString(),
  }));

  await fastify.register(finanzasRoutes, { prefix: '/api/finanzas' });

  // Servir el frontend React compilado (client/dist) directamente en 127.0.0.1:3000
  const distDir = path.resolve(__dirname, '..', 'client', 'dist');
  if (fs.existsSync(distDir)) {
    await fastify.register(fastifyStatic, {
      root: distDir,
      prefix: '/',
    });

    fastify.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Ruta API no encontrada' });
      }
      return reply.sendFile('index.html');
    });
  }

  return fastify;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const app = await buildApp();
  try {
    await app.listen({ port, host });
    console.log(`Finanzas Local corriendo en http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}
