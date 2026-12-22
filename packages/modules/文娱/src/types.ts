export type MediaType =
  'game' | 'novel' | 'book' | 'anime' | 'comic' | 'movie' | 'tv' | 'music' | 'other'
export type MediaStatus = 'planned' | 'doing' | 'done' | 'paused' | 'dropped'
export type MediaAssetType = 'cover' | 'backdrop' | 'screenshot' | 'logo' | 'other'

export interface MediaAsset {
  id: string
  media_item_id: string
  asset_type: MediaAssetType
  storage_key: string | null
  external_url: string | null
  thumbnail_url: string | null
  source_provider: string | null
  source_asset_id: string | null
  original_name: string | null
  mime_type: string | null
  width: number | null
  height: number | null
  size: number | null
  attribution: string | null
  license: string | null
  is_primary: boolean
  sort_order: number
  url: string | null
  preview_url: string | null
  created_at: string
  updated_at: string
}

export interface MediaExternalSource {
  id: string
  media_item_id: string
  provider: string
  external_id: string
  external_url: string | null
  fetched_at: string
  created_at: string
  updated_at: string
}

export interface MediaRecord {
  id: string
  title: string
  original_title: string | null
  media_type: MediaType
  status: MediaStatus
  rating: number | null
  creator: string | null
  summary: string | null
  description: string | null
  genres: string[]
  tags: string[]
  personal_tags: string[]
  release_date: string | null
  primary_cover_asset_id: string | null
  primary_cover_asset: MediaAsset | null
  assets: MediaAsset[]
  external_sources: MediaExternalSource[]
  is_visible: boolean
  is_deleted: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface MediaFilterStat {
  name: string
  count: number
}

export interface MediaCreatorSuggestion {
  name: string
  count: number
}

export interface MediaListResponse {
  items: MediaRecord[]
  total: number
  page: number
  page_size: number
  pages: number
  all_data_updated_at: string | null
  /** 公开列表下的分类计数，不受当前分类、状态筛选影响 */
  media_type_counts?: MediaFilterStat[]
  /** 公开列表下当前分类的状态计数，不受状态筛选影响 */
  status_counts?: MediaFilterStat[]
}

export interface MediaPayload {
  title: string
  original_title?: string | null
  media_type: MediaType
  status: MediaStatus
  rating?: number | null
  creator?: string | null
  summary?: string | null
  description?: string | null
  genres?: string[] | null
  tags?: string[] | null
  personal_tags?: string[] | null
  release_date?: string | null
  primary_cover_asset_id?: string | null
  is_visible?: boolean
}

export type MediaSortField =
  | 'updated_at'
  | 'created_at'
  | 'deleted_at'
  | 'title'
  | 'media_type'
  | 'status'
  | 'rating'
  | 'creator'
  | 'genres'
  | 'tags'
  | 'personal_tags'
  | 'is_visible'
  | 'release_date'

export interface MediaListQuery {
  page?: number
  page_size?: number
  media_type?: MediaType | ''
  status?: MediaStatus | ''
  rating?: number | null
  keyword?: string
  genre?: string
  tag?: string
  personal_tag?: string
  is_deleted?: boolean
  sort_by?: MediaSortField
  sort_order?: 'asc' | 'desc'
}

export interface ExternalMediaCandidate {
  provider: string
  external_id: string
  title: string
  original_title: string | null
  media_type: MediaType
  creators: string[]
  summary: string | null
  description: string | null
  genres: string[]
  tags: string[]
  release_date: string | null
  cover_url: string | null
  thumbnail_url: string | null
  external_url: string | null
  raw: Record<string, unknown> | null
}

export interface ExternalMediaSearchResponse {
  items: ExternalMediaCandidate[]
}

export interface ExternalMediaImportPayload {
  provider: string
  external_id: string
  status?: MediaStatus
  rating?: number | null
  is_visible?: boolean
  localize_cover?: boolean
}

export interface ExternalCoverImportPayload {
  external_url: string
  source_provider?: string | null
  source_asset_id?: string | null
  original_name?: string | null
  attribution?: string | null
  license?: string | null
  set_primary?: boolean
}

export interface MediaSourceSettings {
  tmdb_enabled: boolean
  tmdb_configured: boolean
  tmdb_token_updated_at: string | null
  rawg_enabled: boolean
  rawg_configured: boolean
  rawg_api_key_updated_at: string | null
  igdb_enabled: boolean
  igdb_client_id: string
  igdb_configured: boolean
  igdb_access_token_updated_at: string | null
  proxy_url: string
  request_timeout_seconds: number
  image_max_bytes: number
  cache_ttl_seconds: number
  updated_at: string | null
}

export interface MediaSourceSettingsUpdate {
  tmdb_enabled?: boolean
  tmdb_token?: string
  rawg_enabled?: boolean
  rawg_api_key?: string
  igdb_enabled?: boolean
  igdb_client_id?: string
  igdb_access_token?: string
  proxy_url?: string
  request_timeout_seconds?: number
  image_max_bytes?: number
  cache_ttl_seconds?: number
}

export interface MediaSourceTestPayload {
  tmdb_token?: string
  rawg_api_key?: string
  igdb_client_id?: string
  igdb_access_token?: string
  proxy_url?: string
  request_timeout_seconds?: number
}

export interface MediaSourceTestResult {
  provider: string
  ok: boolean
  message: string
  latency_ms: number
}

/** 外部来源导入的同名候选，确认时会合并到本地已有作品。 */
export interface ExternalImportExistingMatch {
  media_id: string
  title: string
  media_type: MediaType
  status: MediaStatus
}

/** 从外部来源标准化出来的导入草稿，不包含外部评分。 */
export interface ExternalImportDraft {
  provider: string
  external_id: string
  title: string
  original_title: string | null
  media_type: MediaType
  suggested_status: MediaStatus
  creator: string | null
  summary: string | null
  genres: string[]
  tags: string[]
  release_date: string | null
  cover_url: string | null
  external_url: string | null
}

export interface ExternalImportCandidate extends ExternalImportDraft {
  existing_matches: ExternalImportExistingMatch[]
}

export interface ExternalImportMergedItem {
  media_id: string
  title: string
  updated_fields: string[]
}

export interface ExternalImportSyncResult {
  provider: string
  total: number
  merged: ExternalImportMergedItem[]
  review_items: ExternalImportCandidate[]
  skipped_deleted_count: number
}

export interface BilibiliFollowSyncPayload {
  uid: string
  include_anime: boolean
  include_drama: boolean
}

export interface ExternalImportCommitItem extends ExternalImportDraft {
  target_media_id: string | null
}

export interface ExternalImportCommitResult {
  created_count: number
  merged_count: number
  skipped_deleted_count: number
  merged: ExternalImportMergedItem[]
}
