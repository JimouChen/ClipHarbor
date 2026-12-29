import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import type { AppConfig } from './config.js';

const password = 'test-password-123';
const apps: FastifyInstance[] = [];

function testConfig(): AppConfig {
  return {
    password,
    sessionSecret: 'test-session-secret-with-sufficient-length',
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    staticDir: '/non-existent-static-dir',
    isProduction: false,
    cookieSecure: false,
    sessionTtlMs: 60_000,
  };
}

async function createTestApp() {
  const app = await buildApp({ config: testConfig() });
  apps.push(app);
  return app;
}

function cookieFrom(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return raw?.split(';')[0] ?? '';
}

async function login(app: FastifyInstance): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { password },
  });
  expect(response.statusCode).toBe(200);
  return cookieFrom(response.headers['set-cookie']);
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('ClipHarbor API', () => {
  it('rejects unauthenticated access and wrong passwords, then accepts login', async () => {
    const app = await createTestApp();

    const unauthorized = await app.inject({ method: 'GET', url: '/api/snippets' });
    expect(unauthorized.statusCode).toBe(401);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password: 'wrong' },
    });
    expect(wrong.statusCode).toBe(401);

    const cookie = await login(app);
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ authenticated: true });
  });

  it('supports CRUD, search escaping, sorting and pagination', async () => {
    const app = await createTestApp();
    const cookie = await login(app);
    const headers = { cookie };

    for (let index = 1; index <= 15; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/snippets',
        headers,
        payload: { title: `服务器配置 ${index}`, content: `第 ${index} 条内容 100%_ready` },
      });
      expect(response.statusCode).toBe(201);
    }

    const defaultPage = await app.inject({ method: 'GET', url: '/api/snippets', headers });
    expect(defaultPage.json().items).toHaveLength(10);
    expect(defaultPage.json().pagination).toEqual({ page: 1, pageSize: 10, total: 15, totalPages: 2 });

    const page2 = await app.inject({
      method: 'GET',
      url: '/api/snippets?page=2&pageSize=12',
      headers,
    });
    expect(page2.statusCode).toBe(200);
    expect(page2.json().items).toHaveLength(3);
    expect(page2.json().pagination).toEqual({ page: 2, pageSize: 12, total: 15, totalPages: 2 });

    const searched = await app.inject({
      method: 'GET',
      url: `/api/snippets?q=${encodeURIComponent('100%_ready')}`,
      headers,
    });
    expect(searched.json().pagination.total).toBe(15);

    const escaped = await app.inject({
      method: 'GET',
      url: `/api/snippets?q=${encodeURIComponent('3_')}`,
      headers,
    });
    expect(escaped.json().pagination.total).toBe(0);

    const targetId = page2.json().items[0].id as string;
    const detail = await app.inject({ method: 'GET', url: `/api/snippets/${targetId}`, headers });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().item.content).toContain('内容');

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/snippets/${targetId}`,
      headers,
      payload: { title: '新标题', content: '更新后的正文' },
    });
    expect(updated.json().item.title).toBe('新标题');
    expect(updated.json().item.content).toBe('更新后的正文');

    const deleted = await app.inject({ method: 'DELETE', url: `/api/snippets/${targetId}`, headers });
    expect(deleted.statusCode).toBe(200);

    const missing = await app.inject({ method: 'GET', url: `/api/snippets/${targetId}`, headers });
    expect(missing.statusCode).toBe(404);
  });

  it('invalidates session on logout and validates input limits', async () => {
    const app = await createTestApp();
    const cookie = await login(app);
    const headers = { cookie };

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/snippets',
      headers,
      payload: { title: '  ', content: '正文' },
    });
    expect(invalid.statusCode).toBe(400);

    await app.inject({ method: 'POST', url: '/api/auth/logout', headers });
    const afterLogout = await app.inject({ method: 'GET', url: '/api/snippets', headers });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('sets HttpOnly session cookies and rate limits brute-force login attempts', async () => {
    const app = await createTestApp();
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password },
    });
    const setCookie = String(loginResponse.headers['set-cookie']);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { password: `bad-${attempt}` },
      });
    }
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { password },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toContain('一分钟');
  });
});
