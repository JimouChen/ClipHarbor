import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from './config.js';
import type { SnippetStore } from './db.js';

export const SESSION_COOKIE = 'clipharbor_session';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function tokenHash(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}

export function verifyPassword(input: string, expected: string): boolean {
  return timingSafeEqual(sha256(input), sha256(expected));
}

export function createSession(reply: FastifyReply, config: AppConfig, store: SnippetStore): void {
  const token = randomBytes(32).toString('base64url');
  store.saveSession(tokenHash(token, config.sessionSecret), Date.now() + config.sessionTtlMs);
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: Math.floor(config.sessionTtlMs / 1000),
  });
}

export function clearSession(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppConfig,
  store: SnippetStore,
): void {
  const token = request.cookies[SESSION_COOKIE];
  if (token) store.deleteSession(tokenHash(token, config.sessionSecret));
  reply.clearCookie(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
  });
}

export function isAuthenticated(request: FastifyRequest, config: AppConfig, store: SnippetStore): boolean {
  const token = request.cookies[SESSION_COOKIE];
  return Boolean(token && store.hasSession(tokenHash(token, config.sessionSecret)));
}
