import { createHmac } from 'node:crypto';
import { resolve } from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  password: string;
  sessionSecret: string;
  port: number;
  host: string;
  dbPath: string;
  staticDir: string;
  isProduction: boolean;
  cookieSecure: boolean;
  sessionTtlMs: number;
}

export function loadConfig(): AppConfig {
  const password = process.env.ACCESS_PASSWORD;
  if (!password) {
    throw new Error('缺少环境变量 ACCESS_PASSWORD，请在 .env 中配置访问密码。');
  }

  const sessionSecret =
    process.env.SESSION_SECRET ||
    createHmac('sha256', password).update('clipharbor-session-key').digest('hex');

  return {
    password,
    sessionSecret,
    port: Number(process.env.PORT || 2333),
    host: process.env.HOST || '0.0.0.0',
    dbPath: resolve(process.env.DB_PATH || './data/clipharbor.db'),
    staticDir: resolve('dist/public'),
    isProduction: process.env.NODE_ENV === 'production',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    sessionTtlMs: 30 * 24 * 60 * 60 * 1000,
  };
}
