import React, { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { themeTint, useAppearance } from './appearance'
import { ActionButton } from './tools-admin/controls'
import { ImageTools } from './tools-admin/ImageTools'
import { FileTransfer } from './tools-admin/FileTransfer'

export { ImageTools, FileTransfer }
export type { ImageToolTab, ImageToolsProps } from './tools-admin/ImageTools'
export type { FileTransferProps } from './tools-admin/FileTransfer'

export type ToolsPage = 'home' | 'image' | 'transfer'
export type ToolsProps = { initialPage?: ToolsPage }

type IconName = React.ComponentProps<typeof Ionicons>['name']

function ToolEntry({
  icon,
  title,
  description,
  tags,
  buttonLabel,
  onOpen,
  disabled = false,
  footnote,
}: {
  icon: IconName
  title: string
  description: string
  tags: string[]
  buttonLabel: string
  onOpen: () => void
  disabled?: boolean
  footnote?: string
}) {
  const { colors: c } = useTheme()
  const { hue } = useAppearance()
  return (
    <View style={{ backgroundColor: c.card, borderRadius: 20, padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: themeTint(hue, 0.16),
          }}
        >
          <Ionicons name={icon} size={24} color={c.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 19, fontWeight: '700' }}>{title}</Text>
          <Text style={{ color: c.text, opacity: 0.6, fontSize: 12, marginTop: 4 }}>
            {tags.join(' · ')}
          </Text>
        </View>
      </View>
      <Text style={{ color: c.text, opacity: 0.74, fontSize: 13, lineHeight: 20 }}>{description}</Text>
      {!!footnote && (
        <Text style={{ color: c.text, opacity: 0.55, fontSize: 12, lineHeight: 18 }}>{footnote}</Text>
      )}
      <ActionButton label={buttonLabel} onPress={onOpen} disabled={disabled} />
    </View>
  )
}

function BackBar({ onBack, label }: { onBack: () => void; label: string }) {
  const { colors: c } = useTheme()
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回工具首页"
        onPress={onBack}
        hitSlop={10}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6 }}
      >
        <Ionicons name="chevron-back" size={18} color={c.primary} />
        <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600' }}>{label}</Text>
      </Pressable>
    </View>
  )
}

export function Tools(props: ToolsProps = {}) {
  const { colors: c } = useTheme()
  const [page, setPage] = useState<ToolsPage>(props.initialPage ?? 'home')

  if (page === 'image') {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
        <BackBar label="工具首页" onBack={() => setPage('home')} />
        <ImageTools />
      </SafeAreaView>
    )
  }
  if (page === 'transfer') {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
        <BackBar label="工具首页" onBack={() => setPage('home')} />
        <FileTransfer signalAuth="bearer" />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
        <View style={{ gap: 6, paddingTop: 2 }}>
          <Text style={{ color: c.primary, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>工具首页</Text>
          <Text style={{ color: c.text, fontSize: 24, fontWeight: '700', lineHeight: 30 }}>
            把常用能力整理成明确入口
          </Text>
          <Text style={{ color: c.text, opacity: 0.65, fontSize: 14, lineHeight: 22 }}>
            图片处理在本机完成；房间直传依赖 WebRTC，当前 Android 版本会先做能力诊断。
          </Text>
        </View>

        <Text style={{ color: c.text, opacity: 0.55, fontSize: 13, fontWeight: '600' }}>图片处理</Text>
        <ToolEntry
          icon="images-outline"
          title="图片工具"
          tags={['图片编辑', '格式转换', '图片拼接']}
          description="裁剪、旋转、翻转、缩放、亮度等调整，批量把 JPG/PNG 转换格式，横向、纵向、字幕条和宫格拼接。所有处理都在手机本地完成。"
          buttonLabel="进入图片工具"
          onOpen={() => setPage('image')}
          footnote="纯 JS 解码与编码（JPG/PNG）；不支持 WebP、AVIF、动图；大图会受内存限制。"
        />

        <Text style={{ color: c.text, opacity: 0.55, fontSize: 13, fontWeight: '600' }}>文件传输</Text>
        <ToolEntry
          icon="cloud-upload-outline"
          title="文件中转站"
          tags={['房间码', '设备直连', '临时传输']}
          description="按房间码发现同一房间的设备，通过 WebRTC DataChannel 在设备之间直接传文件。支持待发送文件、发送/接收进度、接收文件保存与记录清理。"
          buttonLabel="进入中转站"
          onOpen={() => setPage('transfer')}
          footnote="使用设备令牌鉴权连接房间，通过 WebRTC DataChannel 直传；需要 Android 开发包或正式包，不支持 Expo Go。"
        />

        <View style={{ backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 6 }}>
          <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>使用提示</Text>
          <Text style={{ color: c.text, opacity: 0.62, fontSize: 12, lineHeight: 19 }}>
            图片工具每次通过系统选择器选择一张图片，可继续添加多张用于转换或拼接。导出时通过 Android 目录选择器（SAF）保存，未授权目录不会写入文件。
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

export default Tools
