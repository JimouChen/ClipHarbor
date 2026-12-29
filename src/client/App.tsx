import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Check,
  ChevronLeft,
  Clock3,
  Code2,
  Copy,
  FileText,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { PaginationInfo, SnippetSummary, SortOption } from '../shared/types';
import { api, ApiError } from './api';
import { BrandMark } from './components/BrandMark';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LoginView } from './components/LoginView';
import { Pagination } from './components/Pagination';
import { copyText, formatClock, formatDateTime, formatRelativeTime, suggestTitle } from './utils';

const PAGE_SIZE = 10;
const EMPTY_DRAFT = { title: '', content: '' };

interface Draft {
  title: string;
  content: string;
}

interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

interface ToastItem extends ToastOptions {
  id: number;
  message: string;
}

export default function App() {
  const [authState, setAuthState] = useState<'checking' | 'anonymous' | 'authenticated'>('checking');
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then(() => {
        if (active) setAuthState('authenticated');
      })
      .catch(() => {
        if (active) setAuthState('anonymous');
      });

    const handleUnauthorized = () => {
      setSessionExpired(true);
      setAuthState('anonymous');
    };
    window.addEventListener('clipharbor:unauthorized', handleUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('clipharbor:unauthorized', handleUnauthorized);
    };
  }, []);

  if (authState === 'checking') {
    return (
      <div className="boot-screen" aria-label="正在载入">
        <div className="boot-mark">
          <BrandMark size={58} />
        </div>
      </div>
    );
  }

  if (authState === 'anonymous') {
    return (
      <LoginView
        sessionExpired={sessionExpired}
        onSuccess={() => {
          setSessionExpired(false);
          setAuthState('authenticated');
        }}
      />
    );
  }

  return (
    <HarborWorkspace
      onLoggedOut={() => {
        setSessionExpired(false);
        setAuthState('anonymous');
      }}
    />
  );
}

function HarborWorkspace({ onLoggedOut }: { onLoggedOut: () => void }) {
  const [items, setItems] = useState<SnippetSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('updatedAt_desc');
  const [refreshKey, setRefreshKey] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCreatedAt, setSelectedCreatedAt] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [savedDraft, setSavedDraft] = useState<Draft>(EMPTY_DRAFT);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedEditor, setCopiedEditor] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'editor'>('list');
  const [monoMode, setMonoMode] = useState(() => localStorage.getItem('clipharbor-font') === 'mono');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmSaving, setConfirmSaving] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const editorCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const contentEditorRef = useRef<HTMLTextAreaElement>(null);
  const initialLoadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const saveDraftRef = useRef<() => Promise<boolean>>(async () => false);

  const isDirty = draft.title !== savedDraft.title || draft.content !== savedDraft.content;
  dirtyRef.current = isDirty;

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) clearTimeout(timer);
    toastTimersRef.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = ++toastIdRef.current;
      setToasts((current) => [...current.slice(-2), { id, message, ...options }]);
      const timer = setTimeout(
        () => {
          toastTimersRef.current.delete(id);
          setToasts((current) => current.filter((toast) => toast.id !== id));
        },
        options.actionLabel ? 7000 : 3200,
      );
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timer) => clearTimeout(timer));
      if (editorCopyTimerRef.current) clearTimeout(editorCopyTimerRef.current);
      if (cardCopyTimerRef.current) clearTimeout(cardCopyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadSnippet = useCallback(
    async (id: string, switchToEditor = true) => {
      setEditorLoading(true);
      try {
        const { item } = await api.getSnippet(id);
        const nextDraft = { title: item.title, content: item.content };
        setSelectedId(id);
        setSelectedCreatedAt(item.createdAt);
        setDraft(nextDraft);
        setSavedDraft(nextDraft);
        setLastSavedAt(item.updatedAt);
        if (switchToEditor) setMobilePane('editor');
      } catch (error) {
        showToast(error instanceof ApiError ? error.message : '读取文本失败');
      } finally {
        setEditorLoading(false);
      }
    },
    [showToast],
  );

  const openNew = useCallback((switchToEditor = true) => {
    setSelectedId(null);
    setSelectedCreatedAt(null);
    setDraft(EMPTY_DRAFT);
    setSavedDraft(EMPTY_DRAFT);
    setLastSavedAt(null);
    if (switchToEditor) {
      setMobilePane('editor');
      setTimeout(() => contentEditorRef.current?.focus(), 60);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setListLoading(true);
    setListError('');
    api
      .listSnippets({ q: debouncedQuery, page, pageSize: PAGE_SIZE, sort })
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setPagination(result.pagination);
        if (!initialLoadedRef.current) {
          initialLoadedRef.current = true;
          if (result.items[0]) {
            void loadSnippet(result.items[0].id, false);
          } else {
            openNew(false);
          }
        } else if (
          result.pagination.total > 0 &&
          result.pagination.page > result.pagination.totalPages
        ) {
          setPage(result.pagination.totalPages);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setListError(error instanceof ApiError ? error.message : '加载列表失败，请检查网络');
        }
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, sort, page, refreshKey, loadSnippet, openNew]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') setRefreshKey((key) => key + 1);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const handleSave = async (): Promise<boolean> => {
    if (saving) return false;
    if (!draft.content.trim()) {
      showToast('先粘贴或输入一段文本再保存吧');
      contentEditorRef.current?.focus();
      return false;
    }

    const wasNew = selectedId === null;
    const payload = { title: draft.title.trim() || suggestTitle(draft.content), content: draft.content };
    setSaving(true);
    try {
      const response = wasNew
        ? await api.createSnippet(payload)
        : await api.updateSnippet(selectedId, payload);
      const nextDraft = { title: response.item.title, content: response.item.content };
      setSelectedId(response.item.id);
      setSelectedCreatedAt(response.item.createdAt);
      setDraft(nextDraft);
      setSavedDraft(nextDraft);
      setLastSavedAt(response.item.updatedAt);
      showToast(wasNew ? `已保存「${response.item.title}」` : '更改已保存');

      if (wasNew) {
        setSearchInput('');
        setDebouncedQuery('');
        setSort('updatedAt_desc');
        setPage(1);
      }
      setRefreshKey((key) => key + 1);
      return true;
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : '保存失败，请稍后重试');
      return false;
    } finally {
      setSaving(false);
    }
  };
  saveDraftRef.current = handleSave;

  const runWithDirtyGuard = useCallback((action: () => void) => {
    if (!dirtyRef.current) {
      action();
      return;
    }
    pendingActionRef.current = action;
    setConfirmOpen(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveDraftRef.current();
      } else if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (
        event.key === '/' &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement) &&
        !(event.target instanceof HTMLSelectElement)
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleCopy = async (text: string, source: 'editor' | string) => {
    if (!text) return;
    try {
      await copyText(text);
      if (source === 'editor') {
        setCopiedEditor(true);
        if (editorCopyTimerRef.current) clearTimeout(editorCopyTimerRef.current);
        editorCopyTimerRef.current = setTimeout(() => setCopiedEditor(false), 1800);
      } else {
        setCopiedId(source);
        if (cardCopyTimerRef.current) clearTimeout(cardCopyTimerRef.current);
        cardCopyTimerRef.current = setTimeout(() => setCopiedId(null), 1800);
      }
      showToast(`已复制到剪贴板 · ${text.length.toLocaleString()} 字`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '复制失败，请手动复制');
    }
  };

  const handleQuickCopy = async (id: string) => {
    try {
      const { item } = await api.getSnippet(id);
      await handleCopy(item.content, id);
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : '读取文本失败');
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const { item: backup } = await api.getSnippet(id);
      await api.deleteSnippet(id);
      if (selectedId === id) {
        const index = items.findIndex((item) => item.id === id);
        const remaining = items.filter((item) => item.id !== id);
        const fallback = remaining[index] ?? remaining[index - 1];
        if (fallback) {
          await loadSnippet(fallback.id, false);
        } else {
          openNew(false);
        }
      }
      if (items.length === 1 && page > 1) setPage(page - 1);
      setRefreshKey((key) => key + 1);
      showToast('已删除这篇文本', {
        actionLabel: '撤销',
        onAction: async () => {
          try {
            const restored = await api.createSnippet({ title: backup.title, content: backup.content });
            setRefreshKey((key) => key + 1);
            await loadSnippet(restored.item.id);
            showToast('已恢复文本');
          } catch {
            showToast('恢复失败，请稍后重试');
          }
        },
      });
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  const performLogout = async () => {
    try {
      await api.logout();
    } finally {
      onLoggedOut();
    }
  };

  const lineCount = useMemo(() => (draft.content ? draft.content.split('\n').length : 0), [draft.content]);
  const charCount = draft.content.length;

  const handleEditorTab = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Tab' || event.shiftKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const nextContent = `${draft.content.slice(0, start)}  ${draft.content.slice(end)}`;
    setDraft((current) => ({ ...current, content: nextContent }));
    requestAnimationFrame(() => {
      target.selectionStart = start + 2;
      target.selectionEnd = start + 2;
    });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <BrandMark size={40} />
          <div className="brand-copy">
            <span className="brand-name">ClipHarbor</span>
            <span className="brand-tagline">私人停靠收纳处</span>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="secure-badge" title="所有文本保存在这台服务器的 SQLite 数据库中">
            <ShieldCheck size={15} />
            <span>仅限本人 · 跨设备可用</span>
          </div>
          <button
            type="button"
            className="icon-button logout-button"
            onClick={() => runWithDirtyGuard(() => void performLogout())}
            aria-label="退出登录"
            title="退出登录"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className="workspace" id="main-content">
        <section
          className={`sidebar-panel glass-panel ${mobilePane === 'editor' ? 'panel-mobile-hidden' : ''}`}
          aria-label="剪藏列表"
        >
          <div className="sidebar-header">
            <div className="sidebar-title-row">
              <div className="sidebar-title">
                <h2>我的剪藏</h2>
                <span className="count-pill">{pagination.total}</span>
              </div>
              <button
                type="button"
                className="new-note-button"
                onClick={() => runWithDirtyGuard(() => openNew())}
              >
                <Plus size={17} strokeWidth={2.4} />
                新建
              </button>
            </div>

            <div className="search-field">
              <Search size={17} className="search-icon" />
              <input
                ref={searchRef}
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setSearchInput('');
                    searchRef.current?.blur();
                  }
                }}
                placeholder="搜索标题或正文…"
                aria-label="搜索标题或正文"
              />
              {searchInput ? (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => {
                    setSearchInput('');
                    searchRef.current?.focus();
                  }}
                  aria-label="清除搜索"
                >
                  <X size={14} />
                </button>
              ) : (
                <kbd className="search-kbd">/</kbd>
              )}
            </div>

            <div className="filter-row">
              <label className="sr-only" htmlFor="sort-select">
                排序方式
              </label>
              <select
                id="sort-select"
                className="sort-select"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as SortOption);
                  setPage(1);
                }}
              >
                <option value="updatedAt_desc">最近更新优先</option>
                <option value="createdAt_desc">最近创建优先</option>
                <option value="title_asc">按小标题排序</option>
              </select>
              <button
                type="button"
                className="icon-button refresh-button"
                onClick={() => setRefreshKey((key) => key + 1)}
                aria-label="刷新列表"
                title="刷新列表（同步其他设备的更改）"
              >
                <RefreshCw size={15} className={listLoading ? 'spin' : undefined} />
              </button>
            </div>
          </div>

          <div className="snippet-list" role="list" aria-busy={listLoading}>
            {listError && (
              <div className="list-error-state">
                <p>{listError}</p>
                <button type="button" className="soft-button" onClick={() => setRefreshKey((k) => k + 1)}>
                  重新加载
                </button>
              </div>
            )}

            {!listError && listLoading && items.length === 0 && (
              <div className="skeleton-list" aria-label="正在加载列表">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="skeleton-card">
                    <div className="skeleton-line skeleton-title" />
                    <div className="skeleton-line" />
                    <div className="skeleton-line skeleton-short" />
                  </div>
                ))}
              </div>
            )}

            {!listError && !listLoading && items.length === 0 && (
              <div className="empty-list-state">
                <div className="empty-icon">
                  {debouncedQuery ? <Search size={24} /> : <FileText size={24} />}
                </div>
                <h3>{debouncedQuery ? '没有找到匹配的剪藏' : '收纳处还是空的'}</h3>
                <p>
                  {debouncedQuery
                    ? `没有标题或正文包含「${debouncedQuery}」的内容。`
                    : '在任意一台机器粘贴保存，之后在另一台机器打开就能复制。'}
                </p>
                {debouncedQuery ? (
                  <button
                    type="button"
                    className="soft-button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedQuery('');
                    }}
                  >
                    清除搜索
                  </button>
                ) : (
                  <button type="button" className="soft-button" onClick={() => openNew()}>
                    <Plus size={15} />
                    写第一篇
                  </button>
                )}
              </div>
            )}

            {items.map((item) => {
              const active = selectedId === item.id;
              const copied = copiedId === item.id;
              return (
                <article
                  key={item.id}
                  role="listitem"
                  className={`snippet-card ${active ? 'snippet-card-active' : ''}`}
                >
                  <button
                    type="button"
                    className="snippet-card-select"
                    onClick={() => runWithDirtyGuard(() => void loadSnippet(item.id))}
                  >
                    <h3>{item.title}</h3>
                    <p>{item.excerpt || '（无预览）'}</p>
                    <div className="snippet-card-meta">
                      <Clock3 size={12} />
                      <span>{formatRelativeTime(item.updatedAt)}</span>
                      <span className="meta-dot">·</span>
                      <span>{item.charCount.toLocaleString()} 字</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`card-copy-button ${copied ? 'card-copy-success' : ''}`}
                    onClick={() => void handleQuickCopy(item.id)}
                    aria-label={`复制「${item.title}」`}
                    title="复制全文"
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                </article>
              );
            })}
          </div>

          {pagination.total > 0 && (
            <div className="sidebar-footer">
              <Pagination
                page={page}
                totalPages={pagination.totalPages}
                pageSize={pagination.pageSize}
                total={pagination.total}
                onPageChange={(nextPage) => {
                  setPage(nextPage);
                  document.querySelector('.snippet-list')?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          )}
        </section>

        <section
          className={`editor-panel glass-panel ${mobilePane === 'list' ? 'panel-mobile-hidden' : ''}`}
          aria-label="文本编辑器"
        >
          <div className="editor-toolbar">
            <div className="editor-toolbar-left">
              <button
                type="button"
                className="icon-button mobile-back-button"
                onClick={() => setMobilePane('list')}
                aria-label="返回列表"
              >
                <ChevronLeft size={20} />
              </button>
              <div className={`save-status ${isDirty ? 'status-dirty' : 'status-saved'}`} role="status">
                <span className="status-dot" />
                <span>
                  {saving
                    ? '正在保存…'
                    : isDirty
                      ? '未保存更改'
                      : selectedId
                        ? `已保存${lastSavedAt ? ` · ${formatClock(lastSavedAt)}` : ''}`
                        : '新草稿'}
                </span>
              </div>
            </div>

            <div className="editor-actions">
              <div className="font-switch" role="group" aria-label="编辑器字体">
                <button
                  type="button"
                  className={!monoMode ? 'font-switch-active' : ''}
                  onClick={() => {
                    setMonoMode(false);
                    localStorage.setItem('clipharbor-font', 'sans');
                  }}
                  aria-label="使用正文字体"
                  aria-pressed={!monoMode}
                  title="正文字体"
                >
                  <AlignLeft size={15} />
                </button>
                <button
                  type="button"
                  className={monoMode ? 'font-switch-active' : ''}
                  onClick={() => {
                    setMonoMode(true);
                    localStorage.setItem('clipharbor-font', 'mono');
                  }}
                  aria-label="使用等宽字体"
                  aria-pressed={monoMode}
                  title="等宽字体（适合代码与配置）"
                >
                  <Code2 size={15} />
                </button>
              </div>

              <button
                type="button"
                className="soft-button copy-button"
                disabled={!draft.content}
                onClick={() => void handleCopy(draft.content, 'editor')}
                title="复制编辑器中的全部文本"
              >
                {copiedEditor ? <Check size={16} /> : <Copy size={16} />}
                <span className="action-label">{copiedEditor ? '已复制' : '复制'}</span>
              </button>

              <button
                type="button"
                className="primary-button save-button"
                disabled={saving || editorLoading || !draft.content.trim() || (!isDirty && selectedId !== null)}
                onClick={() => void handleSave()}
              >
                {saving ? <RefreshCw size={16} className="spin" /> : <Save size={16} />}
                <span>{saving ? '保存中' : '保存'}</span>
              </button>

              {selectedId && (
                <button
                  type="button"
                  className="icon-button delete-button"
                  disabled={deletingId === selectedId}
                  onClick={() => void handleDelete(selectedId)}
                  aria-label="删除这篇文本"
                  title="删除（可在提示条撤销）"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>

          {editorLoading ? (
            <div className="editor-skeleton" aria-label="正在载入正文">
              <div className="skeleton-line editor-skeleton-title" />
              <div className="editor-skeleton-box" />
            </div>
          ) : (
            <div className="editor-body">
              <label htmlFor="snippet-title" className="sr-only">
                小标题
              </label>
              <input
                id="snippet-title"
                className="title-input"
                value={draft.title}
                maxLength={120}
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                placeholder="小标题（留空将自动取首行命名）"
                autoComplete="off"
              />

              <div className="editor-meta">
                <div className="editor-dates">
                  {selectedCreatedAt ? (
                    <span>创建于 {formatDateTime(selectedCreatedAt)}</span>
                  ) : (
                    <span>准备记录一段新文本</span>
                  )}
                </div>
                <div className="editor-counts">
                  <span>{charCount.toLocaleString()} 字</span>
                  <span className="meta-dot">·</span>
                  <span>{lineCount.toLocaleString()} 行</span>
                </div>
              </div>

              <label htmlFor="snippet-content" className="sr-only">
                文本内容
              </label>
              <textarea
                ref={contentEditorRef}
                id="snippet-content"
                className={`content-editor ${monoMode ? 'content-editor-mono' : ''}`}
                value={draft.content}
                onChange={(event) => setDraft((current) => ({ ...current, content: event.target.value }))}
                onKeyDown={handleEditorTab}
                placeholder={'在这里粘贴或输入文本…\n\n支持直接按 Ctrl/Cmd + V 粘贴、Ctrl/Cmd + S 保存。\n小标题留空也没关系，保存时会自动取第一行作为标题。'}
                spellCheck={false}
              />
            </div>
          )}

          <div className="editor-footer">
            <div className="shortcut-hints">
              <span>
                <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'}</kbd>
                <kbd>S</kbd> 保存
              </span>
              <span>
                <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'}</kbd>
                <kbd>K</kbd> 搜索
              </span>
            </div>
            <span className="local-save-hint">保存在服务器 SQLite · 换台设备刷新即可看到</span>
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={confirmOpen}
        saving={confirmSaving}
        onSaveAndContinue={async () => {
          setConfirmSaving(true);
          const saved = await saveDraftRef.current();
          setConfirmSaving(false);
          if (!saved) return;
          setConfirmOpen(false);
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          action?.();
        }}
        onDiscard={() => {
          setConfirmOpen(false);
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          action?.();
        }}
        onCancel={() => {
          pendingActionRef.current = null;
          setConfirmOpen(false);
        }}
      />

      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast" role="status">
            <span>{toast.message}</span>
            {toast.actionLabel && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  dismissToast(toast.id);
                  void toast.onAction?.();
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="关闭提示"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
