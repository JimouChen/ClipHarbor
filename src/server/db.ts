import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import type { Snippet, SnippetSummary, SortOption } from '../shared/types.js';

export interface ListParams {
  q: string;
  page: number;
  pageSize: number;
  sort: SortOption;
}

export interface SnippetInput {
  title: string;
  content: string;
}

interface SnippetRow {
  id: string;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
}

interface CountRow {
  count: number;
}

const SORT_SQL: Record<SortOption, string> = {
  updatedAt_desc: 'updated_at DESC, id DESC',
  createdAt_desc: 'created_at DESC, id DESC',
  title_asc: 'title COLLATE NOCASE ASC, updated_at DESC',
};

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function buildExcerpt(content: string, query: string): string {
  const compact = content.replace(/\s+/g, ' ').trim();
  if (compact.length <= 180) return compact;
  if (query) {
    const index = compact.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
    if (index >= 0) {
      const start = Math.max(0, index - 48);
      const end = Math.min(compact.length, start + 180);
      return `${start > 0 ? '…' : ''}${compact.slice(start, end)}${end < compact.length ? '…' : ''}`;
    }
  }
  return `${compact.slice(0, 180)}…`;
}

export class SnippetStore {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
    this.migrate();
  }

  private migrate(): void {
    const migrationPath = fileURLToPath(new URL('../../migrations/001_init.sql', import.meta.url));
    this.db.exec(readFileSync(migrationPath, 'utf8'));
  }

  list(params: ListParams): { items: SnippetSummary[]; total: number } {
    const where = params.q
      ? `WHERE title LIKE @pattern ESCAPE '\\' OR content LIKE @pattern ESCAPE '\\'`
      : '';
    const pattern = `%${escapeLike(params.q)}%`;
    const total = (
      this.db
        .prepare(`SELECT COUNT(*) AS count FROM snippets ${where}`)
        .get({ pattern }) as CountRow
    ).count;

    const rows = this.db
      .prepare(
        `SELECT id, title, substr(content, 1, 12000) AS content, length(content) AS full_length,
                created_at, updated_at
         FROM snippets ${where}
         ORDER BY ${SORT_SQL[params.sort]}
         LIMIT @limit OFFSET @offset`,
      )
      .all({
        pattern,
        limit: params.pageSize,
        offset: (params.page - 1) * params.pageSize,
      }) as Array<Omit<SnippetRow, 'content'> & { content: string; full_length: number }>;

    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        excerpt: buildExcerpt(row.content, params.q),
        charCount: row.full_length,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    };
  }

  get(id: string): Snippet | null {
    const row = this.db.prepare('SELECT * FROM snippets WHERE id = ?').get(id) as SnippetRow | undefined;
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      content: row.content,
      excerpt: buildExcerpt(row.content, ''),
      charCount: row.content.length,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  create(input: SnippetInput): Snippet {
    const now = Date.now();
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO snippets (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, input.title, input.content, now, now);
    return this.get(id)!;
  }

  update(id: string, input: SnippetInput): Snippet | null {
    const result = this.db
      .prepare('UPDATE snippets SET title = ?, content = ?, updated_at = ? WHERE id = ?')
      .run(input.title, input.content, Date.now(), id);
    return result.changes ? this.get(id) : null;
  }

  remove(id: string): boolean {
    return this.db.prepare('DELETE FROM snippets WHERE id = ?').run(id).changes > 0;
  }

  saveSession(tokenHash: string, expiresAt: number): void {
    const now = Date.now();
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    this.db
      .prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash, now, expiresAt);
  }

  hasSession(tokenHash: string): boolean {
    const row = this.db
      .prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
      .get(tokenHash) as { expires_at: number } | undefined;
    return Boolean(row && row.expires_at > Date.now());
  }

  deleteSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  close(): void {
    this.db.close();
  }
}
