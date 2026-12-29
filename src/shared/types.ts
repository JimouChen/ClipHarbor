export type SortOption = 'updatedAt_desc' | 'createdAt_desc' | 'title_asc';

export interface SnippetSummary {
  id: string;
  title: string;
  excerpt: string;
  charCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface Snippet extends SnippetSummary {
  content: string;
}

export interface PaginationInfo {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ListSnippetsResponse {
  items: SnippetSummary[];
  pagination: PaginationInfo;
}

export interface SnippetResponse {
  item: Snippet;
}

export interface ApiErrorResponse {
  error: string;
}
