export interface 赞赏方式 {
  name: string
  icon: string
  qr_code: string
  link: string
  description: string
  enabled: boolean
}

export interface 赞赏记录 {
  id: string
  name: string
  amount: string | null
  sponsored_at: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface 赞赏设置 {
  title: string
  description: string
  usage: string
  show_sponsors_list: boolean
  show_button_in_post: boolean
  methods: 赞赏方式[]
  updated_at: string | null
}

export interface 赞赏公开数据 {
  title: string
  description: string
  usage: string
  show_sponsors_list: boolean
  show_button_in_post: boolean
  methods: 赞赏方式[]
  sponsors: 赞赏记录[]
}

export interface 赞赏记录创建 {
  name: string
  amount?: string | null
  sponsored_at?: string | null
  sort_order?: number
}

export interface 赞赏记录更新 {
  name?: string
  amount?: string | null
  sponsored_at?: string | null
  sort_order?: number
}

export const 默认赞赏数据: 赞赏公开数据 = {
  title: '',
  description: '',
  usage: '',
  show_sponsors_list: true,
  show_button_in_post: true,
  methods: [],
  sponsors: [],
}
