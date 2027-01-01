import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_KEYWORD_LENGTH,
  digest,
  formatBillMoney,
  formatDateTime,
  formatFileSize,
  highlightSegments,
  linkHost,
  normalizeKeyword,
  queryString,
  siteLink,
  textMatches,
} from './shared.ts'
import { SEARCH_SOURCE_COUNT, runGlobalSearch } from './providers.ts'
import { Unauthorized } from '../cloud.ts'

test('摘要压缩去除 Markdown 标记与多余空白，并按长度截断', () => {
  assert.equal(digest('  # 标题\n\n![图](x) 正文 [链接](https://a) '), '标题 正文 链接')
  assert.equal(digest('abcdef', 3), 'abc…')
  assert.equal(digest(null), '')
  assert.equal(digest('正文', 10), '正文')
})

test('高亮片段忽略大小写并转义正则特殊字符', () => {
  assert.deepEqual(highlightSegments('Hello WORLD hello', 'hello'), [
    { text: 'Hello', match: true },
    { text: ' WORLD ', match: false },
    { text: 'hello', match: true },
  ])
  assert.deepEqual(highlightSegments('a.b', '.'), [
    { text: 'a', match: false },
    { text: '.', match: true },
    { text: 'b', match: false },
  ])
  assert.deepEqual(highlightSegments('abc', ''), [{ text: 'abc', match: false }])
  assert.deepEqual(highlightSegments('', 'x'), [])
})

test('关键词匹配忽略大小写并跳过空值', () => {
  assert.equal(textMatches(['Foo', null, 'bar'], 'BAR'), true)
  assert.equal(textMatches(['foo', undefined], ' '), false)
  assert.equal(textMatches([], 'x'), false)
})

test('查询串跳过空值、编码关键词并保留 false', () => {
  assert.equal(
    queryString({ search: 'a b', page: 1, empty: '', missing: undefined, flag: false }),
    '?search=a%20b&page=1&flag=false',
  )
  assert.equal(queryString({ a: null }), '')
})

test('页面链接按主站域名映射，开发地址保持原样', () => {
  assert.equal(
    siteLink('https://api.sakurakugu.com/api/v1', '/admin/search'),
    'https://www.sakurakugu.com/admin/search',
  )
  assert.equal(
    siteLink('https://api.sakurakugu.top/api/v1/', 'admin/search'),
    'https://www.sakurakugu.com/admin/search',
  )
  assert.equal(
    siteLink('http://127.0.0.1:8000/api/v1', '/admin/search'),
    'http://127.0.0.1:8000/admin/search',
  )
  assert.equal(siteLink('https://example.test/api/v1', 'a/b'), 'https://example.test/a/b')
  assert.equal(linkHost('https://www.example.com/a?b=1'), 'example.com')
  assert.equal(linkHost('not a url'), 'not a url')
})

test('展示格式与关键词归一的边界', () => {
  assert.equal(formatBillMoney(1234), '¥12.34')
  assert.equal(formatBillMoney(-1234), '¥12.34')
  assert.equal(formatFileSize(1024), '1.0 KB')
  assert.equal(formatFileSize(undefined), '—')
  assert.equal(normalizeKeyword('  FeatherNest  '), 'FeatherNest')
  assert.equal(normalizeKeyword('a'.repeat(200)).length, MAX_KEYWORD_LENGTH)
  assert.equal(formatDateTime(null), '—')
  assert.equal(formatDateTime(new Date(2026, 0, 2, 3, 4, 5).toISOString()), '2026-01-02 03:04')
})

const keyword = 'FeatherNest'
const article = {
  id: 'a1',
  title: '文章 ' + keyword,
  slug: 'article-test',
  content: '正文内容',
  organization_state: 'inbox',
  archived_at: null,
  converted_items: [],
  excerpt: '摘要内容',
  cover_url: null,
  status: 'public',
  view_count: 3,
  like_count: 1,
  liked: false,
  word_count: 20,
  author: { id: 'u1', username: 'tester' },
  category: { id: 'c1', name: '分类', slug: 'cat' },
  tags: [{ id: 't1', name: '标签', slug: 'tag' }],
  is_deleted: false,
  deleted_at: null,
  published_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  last_edited_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  revision: 1,
  has_unpublished_changes: false,
}
const media = {
  id: 'm1',
  title: '作品 ' + keyword,
  original_title: null,
  media_type: 'anime',
  status: 'doing',
  rating: 8,
  creator: '作者',
  summary: '简介',
  description: null,
  genres: ['动画'],
  tags: ['标签'],
  personal_tags: [],
  release_date: '2025-01-01',
  primary_cover_asset_id: null,
  primary_cover_asset: null,
  assets: [],
  external_sources: [],
  is_visible: true,
  is_deleted: false,
  deleted_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}
const page = (items, total = items.length) => ({
  items,
  total,
  page: 1,
  page_size: 20,
  pages: 1,
})

function createApi(failures = {}) {
  const routes = {
    '/articles/blog/manage': page([
      {
        id: 'b1',
        title: '博客 ' + keyword,
        word_count: 10,
        revision: 1,
        has_unpublished_changes: false,
        publication: {
          title: '发布标题 ' + keyword,
          word_count: 10,
          slug: 'blog-test',
          visibility: 'public',
          is_published: true,
          version: 1,
          published_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-02T00:00:00Z',
          view_count: 2,
          like_count: 0,
        },
      },
    ]),
    '/articles/my/list': page([article]),
    '/todos': [
      {
        id: 'todo1',
        title: '待办 ' + keyword,
        description: '说明',
        status: 'todo',
        importance: 2,
        urgency: 3,
        start_date: null,
        end_date: null,
        is_pinned: false,
        is_deleted: false,
        deleted_at: null,
        tags: ['标签'],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
    '/files/search': {
      files: [
        {
          id: 'f1',
          folder_id: null,
          purpose: 'file',
          original_name: '文件 ' + keyword + '.txt',
          url: '/files/f1',
          thumbnail_url: null,
          size: 2048,
          mime_type: 'text/plain',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: null,
          path: '/文件',
          article_id: null,
          article_title: null,
          moment_id: null,
          moment_title: null,
          media_item_id: null,
          media_title: null,
          media_asset_type: null,
        },
      ],
      folders: [
        {
          id: 'd1',
          parent_id: null,
          name: '文件夹 ' + keyword,
          system_key: null,
          path: '/文件夹',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    },
    '/media': { ...page([media]), all_data_updated_at: null },
    '/moments/my/list': page([
      {
        id: 'mo1',
        content: '动态内容 ' + keyword,
        location: null,
        visibility: 'public',
        pinned: false,
        images: [],
        view_count: 1,
        like_count: 1,
        liked: false,
        published_at: '2026-01-01T00:00:00Z',
        last_edited_at: '2026-01-01T00:00:00Z',
        is_published: true,
        is_deleted: false,
        deleted_at: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]),
    '/materials': page([
      {
        id: 'ma1',
        type: 'text',
        title: '资料 ' + keyword,
        content_text: '资料正文',
        note: null,
        status: 'active',
        tags: ['标签'],
        assets: [],
        archived_at: null,
        is_deleted: false,
        deleted_at: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]),
    '/bills/records': page([
      {
        id: 'bi1',
        template_id: null,
        template_title: null,
        type: 'expense',
        amount_cent: 1234,
        merchant: '商户 ' + keyword,
        note: '备注',
        occurred_at: '2026-01-03T12:00:00Z',
        account: { id: 'acc1', name: '现金' },
        target_account: null,
        category: { id: 'bc1', name: '餐饮' },
        created_at: '2026-01-03T12:00:00Z',
        updated_at: '2026-01-03T12:00:00Z',
      },
    ]),
    '/comments/admin': {
      ...page([
        {
          id: 'co1',
          parent_id: null,
          nickname: '访客',
          content: '评论 ' + keyword,
          is_admin: false,
          status: 'approved',
          like_count: 0,
          created_at: '2026-01-01T00:00:00Z',
          target_path: '/blog/article-test',
          target_title: '文章',
        },
      ]),
      counts: { total: 1, pending: 0, approved: 1, rejected: 0, trash: 0, paths: [] },
    },
    '/announcements': page([
      {
        id: 'an1',
        title: '公告 ' + keyword,
        content: '公告内容',
        is_active: true,
        is_deleted: false,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]),
    '/friend-links': {
      ...page([
        {
          id: 'fl1',
          name: '友链 ' + keyword,
          url: 'https://example.test/',
          description: '描述',
          logo_url: null,
          category: '分类',
          status: 'approved',
          is_auto_exchange: false,
          is_deleted: false,
          deleted_at: null,
        },
      ]),
      counts: {},
    },
    '/scheduled-tasks': [
      {
        id: 'sc1',
        name: '任务 ' + keyword,
        runtime: 'python',
        script: 'print("hi")',
        cron: '0 0 * * *',
        timezone: 'Asia/Shanghai',
        enabled: true,
        environment_keys: [],
        notify_on: 'never',
        send_mode: 'parallel',
        channel_ids: [],
        next_run_at: null,
      },
    ],
    '/stats/visitors': {
      ...page([
        {
          id: 'v1',
          ip: '127.0.0.1',
          path: '/测试',
          user_agent: '测试浏览器',
          visit_count: 3,
          first_visited_at: '2026-01-01T00:00:00Z',
          last_visited_at: '2026-01-02T00:00:00Z',
        },
      ]),
      total_visits: 3,
      unique_visitors: 1,
    },
    '/articles': page([article]),
    '/feed': page([
      {
        type: 'moment',
        source_id: 'mo1',
        published_at: '2026-01-01T00:00:00Z',
        moment: {
          id: 'mo1',
          content: '公开动态 ' + keyword,
          location: null,
          visibility: 'public',
          pinned: false,
          images: [],
          view_count: 1,
          like_count: 1,
          liked: false,
          published_at: '2026-01-01T00:00:00Z',
          last_edited_at: '2026-01-01T00:00:00Z',
          user: { id: 'u1', username: 'tester' },
        },
      },
    ]),
    '/media/public': { ...page([media]), all_data_updated_at: null },
    '/categories': [{ id: 'c1', name: '分类 ' + keyword, slug: 'cat', article_count: 2 }],
    '/tags': [{ id: 't1', name: '标签 ' + keyword, slug: 'tag' }],
    '/articles/all-meta': [
      { id: 'a1', title: '文章一', slug: 'a1', series: '系列 ' + keyword },
      { id: 'a2', title: '文章二', slug: 'a2', series: '系列 ' + keyword },
      { id: 'a3', title: '文章三', slug: 'a3', series: '其他' },
    ],
    '/friend-links/public': [
      {
        id: 'pf1',
        name: '公开友链 ' + keyword,
        url: 'https://example.test/',
        description: '公开描述',
        category: '分类',
      },
    ],
    '/announcements/public': [
      {
        id: 'pa1',
        title: '公开公告 ' + keyword,
        content: '内容',
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    '/users/owner': {
      id: 'o1',
      username: keyword,
      about: '关于 ' + keyword,
      created_at: '2026-01-01T00:00:00Z',
    },
    '/site/public': {
      title: '测试站点',
      description: '站点描述',
      author: '测试作者',
      site_url: 'https://example.test',
      bookmarks: {
        groups: [
          {
            id: 'dev',
            name: '开发',
            enabled: true,
            items: [
              {
                title: 'FeatherNest',
                url: 'https://github.com/sakurakugu/FeatherNest',
                desc: '个人多端系统',
                enabled: true,
              },
            ],
          },
        ],
      },
      projects: {
        items: [
          {
            id: 'feathernest',
            title: 'FeatherNest',
            description: '个人多端系统 ' + keyword,
            status: 'developing',
            tags: ['Vue'],
            published: '2026-01-01',
            link: [],
          },
        ],
      },
    },
  }
  const calls = []
  const api = async (path, method) => {
    calls.push({ path, method })
    const route = path.split('?')[0]
    if (failures[route]) throw failures[route]
    if (!(route in routes)) throw new Error('未模拟的接口: ' + route)
    return routes[route]
  }
  return { api, calls }
}

const EXPECTED_LABELS = [
  '博客管理',
  '文章管理',
  '待办事项',
  '文件管理',
  '作品推荐',
  '动态管理',
  '资料库',
  '账单管理',
  '评论管理',
  '公告管理',
  '友链管理',
  '定时任务',
  '访问记录',
  '文章',
  '动态',
  '已阅',
  '分类',
  '标签',
  '系列',
  '友链',
  '公告',
  '项目',
  '书签',
  '关于我',
]

test('聚合 24 个来源并按类型分组，结果总数等于各分组之和', async () => {
  assert.equal(SEARCH_SOURCE_COUNT, 24)
  const { api, calls } = createApi()
  const result = await runGlobalSearch(api, keyword)
  assert.equal(result.failures.length, 0)
  assert.deepEqual(
    result.groups.map((group) => group.label),
    EXPECTED_LABELS,
  )
  assert.equal(
    result.total,
    result.groups.reduce((sum, group) => sum + group.total, 0),
  )
  assert.ok(result.total > 0)
  assert.ok(calls.every((call) => !call.method || call.method === 'GET'))
  const paths = calls.map((call) => call.path)
  assert.ok(paths.includes('/files/search?keyword=' + keyword))
  assert.ok(paths.includes('/todos?is_deleted=false'))
  assert.ok(paths.includes('/scheduled-tasks'))
  assert.ok(paths.includes('/articles/all-meta'))
  assert.ok(
    paths.some((path) => path.startsWith('/comments/admin?') && path.includes('search=' + keyword)),
  )
  assert.ok(
    paths.some((path) => path.startsWith('/bills/records?') && path.includes('keyword=' + keyword)),
  )
  assert.ok(
    paths.some(
      (path) => path.startsWith('/stats/visitors?') && path.includes('keyword=' + keyword),
    ),
  )

  const groups = Object.fromEntries(result.groups.map((group) => [group.id, group]))
  assert.equal(groups.blog.items[0].target.slug, 'blog-test')
  assert.equal(groups['public-articles'].items[0].target.slug, 'article-test')
  assert.equal(groups['public-moments'].items[0].target.id, 'mo1')
  assert.equal(groups.bookmarks.items[0].href, 'https://github.com/sakurakugu/FeatherNest')
  assert.ok(groups.files.items.some((item) => item.badge === '文件夹'))
  assert.equal(groups.files.total, 2)
  assert.equal(groups.tags.items[0].title, '#标签 ' + keyword)
  assert.equal(groups.series.total, 1)
  assert.ok(groups.projects.items.length > 0)
})

test('单个来源失败只记录失败信息，不影响其他分组', async () => {
  const { api } = createApi({ '/files/search': new Error('文件搜索暂时不可用') })
  const result = await runGlobalSearch(api, keyword)
  assert.equal(result.failures.length, 1)
  assert.equal(result.failures[0].label, '文件管理')
  assert.equal(
    result.groups.some((group) => group.id === 'files'),
    false,
  )
  assert.equal(result.groups.length, 23)
  assert.ok(result.groups.some((group) => group.id === 'articles'))
})

test('登录过期时向上抛出 Unauthorized，避免吞掉会话失效', async () => {
  const { api } = createApi({ '/todos': new Unauthorized('登录已过期') })
  await assert.rejects(runGlobalSearch(api, keyword), Unauthorized)
})

test('空关键词不发请求，关键词会编码到查询串', async () => {
  let called = 0
  const empty = await runGlobalSearch(async () => {
    called += 1
    return {}
  }, '   ')
  assert.equal(called, 0)
  assert.deepEqual(empty, { groups: [], total: 0, failures: [] })

  const { api, calls } = createApi()
  await runGlobalSearch(api, 'a&b? c')
  assert.equal(
    calls.some((call) => call.path.includes('search=a%26b%3F%20c')),
    true,
  )
})
