import { useState } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { ChipGroup } from './controls'
import { ImageEditor } from './ImageEditor'
import { ImageConverter } from './ImageConverter'
import { ImageStitcher } from './ImageStitcher'

export type ImageToolTab = 'editor' | 'convert' | 'stitch'

export type ImageToolsProps = {
  initialTab?: ImageToolTab
}

const TABS: Array<[ImageToolTab, string]> = [
  ['editor', '图片编辑'],
  ['convert', '格式转换'],
  ['stitch', '图片拼接'],
]

export function ImageTools(props: ImageToolsProps = {}) {
  const { colors: c } = useTheme()
  const [tab, setTab] = useState<ImageToolTab>(props.initialTab ?? 'editor')
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2, gap: 8 }}>
        <Text style={{ color: c.text, fontSize: 24, fontWeight: '700' }}>图片工具</Text>
        <Text style={{ color: c.text, opacity: 0.6, fontSize: 13, lineHeight: 19 }}>
          编辑、转换、拼接都在手机本地用纯 JS 处理，不上传原图；支持 JPG、PNG。
        </Text>
        <ChipGroup items={TABS} value={tab} onChange={setTab} />
      </View>
      <View style={{ flex: 1 }}>
        {tab === 'editor' && <ImageEditor />}
        {tab === 'convert' && <ImageConverter />}
        {tab === 'stitch' && <ImageStitcher />}
      </View>
    </View>
  )
}
