import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true } })
after(() => server.close())
const { renderArticleMarkdown } = await server.ssrLoadModule('/packages/modules/文章/src/markdown.ts')
const { normalizeSerializedMarkdown } = await server.ssrLoadModule(
  '/packages/modules/文章/src/components/MilkdownMarkdown编辑器/MilkdownMarkdown序列化.ts',
)

test('提示块使用原有皮肤与转义标题，正文继续按 Markdown 渲染', () => {
  const { html } = renderArticleMarkdown(':::note[<标题>]\n**正文**\n:::')
  assert.match(html, /admonition bdm-note/)
  assert.match(html, /data-admonition-type="note"/)
  assert.match(html, /&lt;标题&gt;/)
  assert.match(html, /<strong>正文<\/strong>/)
  assert.match(html, /archive-admonition__content/)
})

test('代码围栏里的容器标记不会被解释为提示块', () => {
  for (const fence of ['```', '~~~']) {
    const { html } = renderArticleMarkdown(`${fence}text\n:::note\n代码\n:::\n${fence}`)
    assert.doesNotMatch(html, /class="admonition/)
    assert.match(html, /:::note/)
  }
})

test('不同长度围栏支持嵌套，列表与引用中也能使用提示块', () => {
  const { html } = renderArticleMarkdown('::::note[外层]\n:::warning[内层]\n内容\n:::\n::::')
  assert.equal((html.match(/class="admonition /g) ?? []).length, 2)
  const quote = renderArticleMarkdown('> :::tip\n> 内容\n> :::').html
  assert.match(quote, /<blockquote>/)
  assert.match(quote, /admonition bdm-tip/)
})

test('未知容器不转换，标题锚点按 GitHub 风格由标题文本生成', () => {
  const { html, headings } = renderArticleMarkdown(':::unknown\n普通内容\n:::\n\n# 标题')
  assert.doesNotMatch(html, /class="admonition/)
  assert.equal(headings[0].id, '标题')
  assert.match(html, /<h1 id="标题">/)

  const duplicate = renderArticleMarkdown('## 同名标题\n\n## 同名标题').html
  assert.match(duplicate, /<h2 id="同名标题">/)
  assert.match(duplicate, /<h2 id="同名标题-1">/)
})

const wikiArticles = [
  {
    slug: 'plantuml-guide',
    title: 'PlantUML 指南',
    excerpt: '用文本描述图表',
    cover_url: '/files/wiki-cover.png',
    published_at: '2026-03-08T12:00:00Z',
    category: { name: '技术' },
    tags: [{ name: '图表' }, { name: '指南' }],
  },
  { slug: 'guide/inner-note', title: '唯一文件名' },
]

test('行内 Wiki Link 使用文章标题或别名并生成站内地址', () => {
  const { html } = renderArticleMarkdown(
    '请看 [[plantuml-guide]] 和 [[plantuml-guide|图示指南]]。',
    { wikiLink: { articles: wikiArticles } },
  )
  assert.match(html, /<a class="article-wiki-link" href="\/blog\/plantuml-guide" data-wiki-link>PlantUML 指南<\/a>/)
  assert.match(html, /<a class="article-wiki-link" href="\/blog\/plantuml-guide" data-wiki-link>图示指南<\/a>/)
  assert.doesNotMatch(html, /data-wiki-link-card=/)
})

test('独占段落的 Wiki Link 生成带摘要、日期、分类、标签与封面的文章卡片', () => {
  const { html } = renderArticleMarkdown('[[plantuml-guide]]', {
    wikiLink: { articles: wikiArticles },
  })
  assert.match(html, /<div class="article-wiki-card-host" data-wiki-link-card="plantuml-guide" data-wiki-link-card-title="PlantUML 指南"><\/div>/)
  assert.doesNotMatch(html, /article-wiki-link/)

  const aliasCard = renderArticleMarkdown('[[plantuml-guide|自定义标题]]', {
    wikiLink: { articles: wikiArticles },
  }).html
  assert.match(aliasCard, /<div class="article-wiki-card-host" data-wiki-link-card="plantuml-guide" data-wiki-link-card-title="自定义标题"><\/div>/)
})

test('与链接目标相同的 Obsidian 自动别名回退到文章标题', () => {
  const { html } = renderArticleMarkdown('[[plantuml-guide|plantuml-guide]]', {
    wikiLink: { articles: wikiArticles },
  })
  assert.match(html, /<div class="article-wiki-card-host" data-wiki-link-card="plantuml-guide" data-wiki-link-card-title="PlantUML 指南"><\/div>/)
})

test('Wiki Link 支持标题锚点、本页标题以及未带目录的唯一末段匹配', () => {
  const context = { wikiLink: { articles: wikiArticles } }
  const headingLink = renderArticleMarkdown('[[plantuml-guide#安装步骤]]', context).html
  assert.match(headingLink, /href="\/blog\/plantuml-guide#安装步骤"/)
  assert.match(headingLink, /data-wiki-link>PlantUML 指南#安装步骤<\/a>/)
  assert.doesNotMatch(headingLink, /data-wiki-link-card=/)

  const headingAlias = renderArticleMarkdown('[[plantuml-guide#安装步骤|查看步骤]]', context).html
  assert.match(headingAlias, /href="\/blog\/plantuml-guide#安装步骤"/)
  assert.match(headingAlias, /data-wiki-link>查看步骤<\/a>/)

  const localHeading = renderArticleMarkdown('[[#本页目标|跳到本页目标]]', context).html
  assert.match(localHeading, /href="#本页目标"/)
  assert.match(localHeading, /data-wiki-link>跳到本页目标<\/a>/)

  const basenameLink = renderArticleMarkdown('[[inner-note]]', context).html
  assert.match(basenameLink, /data-wiki-link-card="guide\/inner-note"/)
  assert.match(basenameLink, /data-wiki-link-card-title="唯一文件名"/)
})

test('Wiki Link 不解析代码、附件嵌入和链接内的内容，未知文章回退为普通站内链接', () => {
  const context = { wikiLink: { articles: wikiArticles } }
  const code = renderArticleMarkdown('行内 `[[plantuml-guide]]`\n\n```md\n[[plantuml-guide]]\n```', context).html
  assert.doesNotMatch(code, /data-wiki-link/)

  const embed = renderArticleMarkdown('![[plantuml-guide]]', context).html
  assert.doesNotMatch(embed, /data-wiki-link/)
  assert.match(embed, /!\[\[plantuml-guide\]\]/)

  const nested = renderArticleMarkdown('[看一下 [[plantuml-guide]]](https://example.com)', context).html
  assert.doesNotMatch(nested, /data-wiki-link/)
  assert.match(nested, /href="https:\/\/example\.com">看一下 \[\[plantuml-guide\]\]<\/a>/)

  const unknown = renderArticleMarkdown('[[missing-note]]', context).html
  assert.match(unknown, /href="\/blog\/missing-note"/)
  assert.match(unknown, /data-wiki-link>missing-note<\/a>/)
})

const { 编码PlantUML源码, 注入PlantUML主题 } = await server.ssrLoadModule(
  '/packages/modules/文章/src/plantuml.ts',
)
const { inflateSync } = await import('fflate')

function 解码PlantUML(encoded) {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'
  const values = [...encoded].map((char) => alphabet.indexOf(char))
  const bytes = []
  for (let index = 0; index < values.length; index += 4) {
    const [v1 = 0, v2 = 0, v3 = 0, v4 = 0] = values.slice(index, index + 4)
    bytes.push(((v1 << 2) | (v2 >> 4)) & 0xff)
    bytes.push((((v2 & 0xf) << 4) | (v3 >> 2)) & 0xff)
    bytes.push((((v3 & 0x3) << 6) | v4) & 0xff)
  }
  return new TextDecoder().decode(inflateSync(Uint8Array.from(bytes)))
}

test('PlantUML 源码使用 raw DEFLATE 与专用 base64 编码并可按原样解码', () => {
  const source = '@startuml\nAlice -> Bob: 你好\n@enduml'
  const encoded = 编码PlantUML源码(source)
  assert.match(encoded, /^[0-9A-Za-z_-]+$/)
  assert.equal(encoded.includes('='), false)
  assert.equal(解码PlantUML(encoded), source)
})

test('PlantUML 主题注入尊重显式主题并在 @startuml 之后插入', () => {
  assert.equal(
    注入PlantUML主题('@startuml\nA -> B\n@enduml', 'cyborg'),
    '@startuml\n!theme cyborg\nA -> B\n@enduml',
  )
  assert.equal(注入PlantUML主题('@startuml\n!theme plain\n@enduml', 'cyborg'), '@startuml\n!theme plain\n@enduml')
  assert.equal(注入PlantUML主题('A -> B', ''), 'A -> B')
  assert.equal(注入PlantUML主题('A -> B', 'cyborg'), '!theme cyborg\nA -> B')
})

test('plantuml 代码块渲染为明暗双主题的图表图片并回退空代码块', () => {
  const { html } = renderArticleMarkdown('```plantuml\n@startuml\nA -> B: 你好\n@enduml\n```')
  assert.match(html, /class="plantuml-diagram-container"/)
  assert.match(html, /class="plantuml-image"/)
  assert.match(html, /src="https:\/\/www\.plantuml\.com\/plantuml\/svg\/[0-9A-Za-z_-]+"/)
  assert.match(html, /data-light-src="/)
  assert.match(html, /data-dark-src="/)
  const light = html.match(/data-light-src="([^"]+)"/)?.[1]
  const dark = html.match(/data-dark-src="([^"]+)"/)?.[1]
  assert.ok(light && dark)
  assert.notEqual(light, dark)
  assert.equal(解码PlantUML(light.split('/svg/')[1]), '@startuml\nA -> B: 你好\n@enduml\n')
  assert.match(解码PlantUML(dark.split('/svg/')[1]), /^@startuml\n!theme cyborg\nA -> B: 你好/)
  assert.doesNotMatch(html, /<pre/)

  const explicitTheme = renderArticleMarkdown('```plantuml\n@startuml\n!theme plain\nA -> B\n@enduml\n```').html
  assert.match(explicitTheme, /data-light-src="([^"]+)"/)
  assert.equal(
    explicitTheme.match(/data-light-src="([^"]+)"/)?.[1],
    explicitTheme.match(/data-dark-src="([^"]+)"/)?.[1],
  )

  const empty = renderArticleMarkdown('```plantuml\n  \n```').html
  assert.doesNotMatch(empty, /plantuml-diagram-container/)
})

test('Milkdown 序列化产生的 Wiki Link 方括号转义会被还原', () => {
  assert.equal(
    normalizeSerializedMarkdown('请参阅 \\[\\[lai-yuan]] 和 \\[\\[lai-yuan|别名]]。'),
    '请参阅 [[lai-yuan]] 和 [[lai-yuan|别名]]。',
  )
  assert.equal(normalizeSerializedMarkdown('\\[\\[slug#标题|别名]]'), '[[slug#标题|别名]]')
  assert.equal(normalizeSerializedMarkdown('[[已经正常的链接]]'), '[[已经正常的链接]]')
})
