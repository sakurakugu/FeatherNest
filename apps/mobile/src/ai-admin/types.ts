import type { paths } from '../../../../packages/api/src/generated/system'

/** 云端管理接口返回的 AI 配置（字段与后台管理页一致）。 */
export type AISettings = Required<
  paths['/ai/settings']['get']['responses'][200]['content']['application/json']
>

export type AIConfig = Omit<AISettings, 'has_secret' | 'secret_updated_at' | 'updated_at'>

/** 保存 AI 配置时可附带新密钥；省略表示沿用已保存密钥。 */
export type AIConfigPayload = AIConfig & { secret?: string }

export type AIToolModule =
  paths['/ai/tool-modules']['get']['responses'][200]['content']['application/json'][number]

export type AIModel =
  paths['/ai/models']['post']['responses'][200]['content']['application/json'][number]

export type AITestResponse =
  paths['/ai/test']['post']['responses'][200]['content']['application/json']

export type AICallLogListResponse =
  paths['/ai/logs']['get']['responses'][200]['content']['application/json']

export type AICallLog = AICallLogListResponse['items'][number]

export type MCPScope = 'mcp_readonly' | 'mcp_full'

export type MCPTokenInfo =
  paths['/auth/mcp/token']['get']['responses'][200]['content']['application/json'][number]

export type MCPTokenCreateResponse =
  paths['/auth/mcp/token']['post']['responses'][201]['content']['application/json']

export type MCPTokenCreatePayload = {
  name: string
  scope: MCPScope
  mcp_modules: string[] | null
  client_version?: string | null
  platform?: string | null
}

/** 表单里的数字字段用字符串保存，避免输入过程中被强制转换为 0。 */
export type AIConfigDraft = {
  enabled: boolean
  api_format: AIConfig['api_format']
  base_url: string
  model: string
  max_output_tokens: string
  timeout_seconds: string
  system_prompt: string
  reasoning_effort: string
  tool_scope: AIConfig['tool_scope']
  tool_modules: string[] | null
  max_tool_rounds: string
}

export type AILogSortField =
  'created_at' | 'model' | 'status' | 'duration_ms' | 'first_token_ms' | 'total_tokens'

export type MCPClient = 'magpie' | 'ccswitch' | 'codex' | 'json'
