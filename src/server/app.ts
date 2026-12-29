import { existsSync } from 'node:fs';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import type { ListSnippetsResponse } from '../shared/types.js';
import { clearSession, createSession, isAuthenticated, verifyPassword } from './auth.js';
import type { AppConfig } from './config.js';
import { SnippetStore } from './db.js';

const credentialsSchema = z.object({
  password: z.string().min(1, '请输入访问密码').max(256),
});

const snippetSchema = z.object({
  title: z.string().trim().min(1, '请填写小标题').max(120, '小标题最多 120 个字符'),
  content: z
    .string()
    .max(200_000, '单篇文本最多 200,000 个字符')
    .refine((value) => value.trim().length > 0, '文本内容不能为空'),
});

const listQuerySchema = z.object({
  q: z.string().trim().max(100, '搜索关键词最多 100 个字符').default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(['updatedAt_desc', 'createdAt_desc', 'title_asc']).default('updatedAt_desc'),
});

export interface BuildAppOptions {
  config: AppConfig;
  logger?: boolean;
}

export async function buildApp({ config, logger = false }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger,
    bodyLimit: 1024 * 1024,
    trustProxy: false,
  });
  const store = new SnippetStore(config.dbPath);

  app.addHook('onClose', async () => {
    store.close();
  });

  app.setErrorHandler((error: unknown, request: FastifyRequest, reply: FastifyReply) => {
    const fastifyError = error as { statusCode?: number; message?: string };
    const statusCode = typeof fastifyError.statusCode === 'number' ? fastifyError.statusCode : 500;
    if (statusCode === 429) {
      reply.code(429).send({ error: '尝试过于频繁，请一分钟后再试。' });
      return;
    }
    if (statusCode >= 500) {
      request.log.error(error);
      reply.code(500).send({ error: '服务器开小差了，请稍后重试。' });
      return;
    }
    reply.code(statusCode).send({ error: fastifyError.message || '请求无效' });
  });

  await app.register(helmet, {
    contentSecurityPolicy: config.isProduction
      ? {
          useDefaults: false,
          directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:'],
            fontSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
          },
        }
      : false,
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: false,
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  const requireAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isAuthenticated(request, config, store)) {
      reply.code(401).send({ error: '请先登录' });
    }
  };

  app.get('/api/health', async () => ({ status: 'ok' }));

  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const parsed = credentialsSchema.safeParse(request.body);
      if (!parsed.success) {
        reply.code(400).send({ error: parsed.error.issues[0]?.message ?? '请输入密码' });
        return;
      }
      if (!verifyPassword(parsed.data.password, config.password)) {
        reply.code(401).send({ error: '密码不正确，请重试' });
        return;
      }
      createSession(reply, config, store);
      reply.send({ ok: true });
    },
  );

  app.get('/api/auth/me', async (request, reply) => {
    if (!isAuthenticated(request, config, store)) {
      reply.code(401).send({ error: '未登录' });
      return;
    }
    reply.send({ authenticated: true });
  });

  app.post('/api/auth/logout', async (request, reply) => {
    clearSession(request, reply, config, store);
    reply.send({ ok: true });
  });

  await app.register(
    async (protectedApi) => {
      protectedApi.addHook('preHandler', requireAuth);

      protectedApi.get('/snippets', async (request, reply) => {
        const parsed = listQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          reply.code(400).send({ error: parsed.error.issues[0]?.message ?? '查询参数无效' });
          return;
        }
        const { q, page, pageSize, sort } = parsed.data;
        const { items, total } = store.list({ q, page, pageSize, sort });
        const response: ListSnippetsResponse = {
          items,
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
          },
        };
        reply.send(response);
      });

      protectedApi.get<{ Params: { id: string } }>('/snippets/:id', async (request, reply) => {
        const item = store.get(request.params.id);
        if (!item) {
          reply.code(404).send({ error: '这篇文本不存在或已被删除' });
          return;
        }
        reply.send({ item });
      });

      protectedApi.post('/snippets', async (request, reply) => {
        const parsed = snippetSchema.safeParse(request.body);
        if (!parsed.success) {
          reply.code(400).send({ error: parsed.error.issues[0]?.message ?? '内容格式不正确' });
          return;
        }
        const item = store.create(parsed.data);
        reply.code(201).send({ item });
      });

      protectedApi.put<{ Params: { id: string } }>('/snippets/:id', async (request, reply) => {
        const parsed = snippetSchema.safeParse(request.body);
        if (!parsed.success) {
          reply.code(400).send({ error: parsed.error.issues[0]?.message ?? '内容格式不正确' });
          return;
        }
        const item = store.update(request.params.id, parsed.data);
        if (!item) {
          reply.code(404).send({ error: '这篇文本不存在或已被删除' });
          return;
        }
        reply.send({ item });
      });

      protectedApi.delete<{ Params: { id: string } }>('/snippets/:id', async (request, reply) => {
        if (!store.remove(request.params.id)) {
          reply.code(404).send({ error: '这篇文本不存在或已被删除' });
          return;
        }
        reply.send({ ok: true });
      });
    },
    { prefix: '/api' },
  );

  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/api/') && existsSync(config.staticDir)) {
      reply.sendFile('index.html');
      return;
    }
    reply.code(404).send({ error: '接口不存在' });
  });

  if (existsSync(config.staticDir)) {
    await app.register(fastifyStatic, {
      root: config.staticDir,
      index: ['index.html'],
      maxAge: config.isProduction ? '1h' : 0,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.header('Cache-Control', 'no-cache');
      },
    });
  }

  return app;
}
