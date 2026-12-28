import { useRef } from 'react'
import { PanResponder, Text, View } from 'react-native'
import type { CropRect } from './imageOps'

type Corner = 'nw' | 'ne' | 'sw' | 'se'

export type CropOverlayProps = {
  /** 显示区域尺寸（dp） */
  width: number
  height: number
  /** 变换后原图的像素尺寸 */
  fullWidth: number
  fullHeight: number
  crop: CropRect
  aspectRatio: number | null
  onChange: (crop: CropRect) => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** 可拖动选区与四角缩放的裁剪蒙层；坐标按原图像素回传。 */
export function CropOverlay(props: CropOverlayProps) {
  const latest = useRef(props)
  latest.current = props
  const start = useRef<CropRect>(props.crop)

  const moveResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = latest.current.crop
      },
      onPanResponderMove: (_event, gesture) => {
        const { width, height, fullWidth, fullHeight, onChange } = latest.current
        const sx = fullWidth / Math.max(1, width)
        const sy = fullHeight / Math.max(1, height)
        const base = start.current
        const x = clamp(Math.round(base.x + gesture.dx * sx), 0, Math.max(0, fullWidth - base.width))
        const y = clamp(Math.round(base.y + gesture.dy * sy), 0, Math.max(0, fullHeight - base.height))
        onChange({ ...base, x, y })
      },
    }),
  ).current

  const cornerResponders = useRef<Partial<Record<Corner, ReturnType<typeof PanResponder.create>>>>({})
  const cornerStarts = useRef<Partial<Record<Corner, CropRect>>>({})
  const corners: Corner[] = ['nw', 'ne', 'sw', 'se']

  function cornerResponder(corner: Corner) {
    const existing = cornerResponders.current[corner]
    if (existing) return existing
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        cornerStarts.current[corner] = latest.current.crop
      },
      onPanResponderMove: (_event, gesture) => {
        const { width, height, fullWidth, fullHeight, aspectRatio, onChange } = latest.current
        const base = cornerStarts.current[corner] ?? latest.current.crop
        const sx = fullWidth / Math.max(1, width)
        const sy = fullHeight / Math.max(1, height)
        const dx = gesture.dx * sx
        const dy = gesture.dy * sy
        const west = corner === 'nw' || corner === 'sw'
        const north = corner === 'nw' || corner === 'ne'
        const anchorX = west ? base.x + base.width : base.x
        const anchorY = north ? base.y + base.height : base.y
        const minSize = 24
        if (aspectRatio) {
          // 锁定比例时以宽度变化为主，按对侧锚点约束在画布内。
          const proposedWidth = west ? anchorX - (base.x + dx) : base.x + base.width + dx - anchorX
          const maxWidth = Math.min(west ? anchorX : fullWidth - anchorX, (north ? anchorY : fullHeight - anchorY) * aspectRatio)
          const nextWidth = clamp(proposedWidth, minSize, Math.max(minSize, maxWidth))
          const nextHeight = nextWidth / aspectRatio
          const x = west ? anchorX - nextWidth : anchorX
          const y = north ? anchorY - nextHeight : anchorY
          onChange(clampCropValue({ x, y, width: nextWidth, height: nextHeight }, fullWidth, fullHeight))
          return
        }
        let x = west ? base.x + dx : base.x
        let y = north ? base.y + dy : base.y
        let nextWidth = west ? base.width - dx : base.width + dx
        let nextHeight = north ? base.height - dy : base.height + dy
        nextWidth = clamp(nextWidth, minSize, fullWidth)
        nextHeight = clamp(nextHeight, minSize, fullHeight)
        if (west) x = anchorX - nextWidth
        if (north) y = anchorY - nextHeight
        if (x < 0) { nextWidth += x; x = 0 }
        if (y < 0) { nextHeight += y; y = 0 }
        if (x + nextWidth > fullWidth) nextWidth = fullWidth - x
        if (y + nextHeight > fullHeight) nextHeight = fullHeight - y
        onChange(clampCropValue({ x, y, width: nextWidth, height: nextHeight }, fullWidth, fullHeight))
      },
    })
    cornerResponders.current[corner] = responder
    return responder
  }

  if (props.width <= 0 || props.height <= 0) return null
  const sx = props.width / Math.max(1, props.fullWidth)
  const sy = props.height / Math.max(1, props.fullHeight)
  const left = props.crop.x * sx
  const top = props.crop.y * sy
  const cropWidth = props.crop.width * sx
  const cropHeight = props.crop.height * sy
  const right = Math.max(0, props.width - left - cropWidth)
  const bottom = Math.max(0, props.height - top - cropHeight)

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: props.width, height: props.height }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: props.width, height: Math.max(0, top), backgroundColor: 'rgba(0,0,0,0.42)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: top + cropHeight, width: props.width, height: Math.max(0, bottom), backgroundColor: 'rgba(0,0,0,0.42)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top, width: Math.max(0, left), height: cropHeight, backgroundColor: 'rgba(0,0,0,0.42)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: left + cropWidth, top, width: Math.max(0, right), height: cropHeight, backgroundColor: 'rgba(0,0,0,0.42)' }} />
      <View
        {...moveResponder.panHandlers}
        style={{
          position: 'absolute',
          left,
          top,
          width: cropWidth,
          height: cropHeight,
          borderWidth: 2,
          borderColor: '#fff',
        }}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 4, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
          <Text style={{ color: '#fff', fontSize: 11 }}>
            {Math.round(props.crop.width)} × {Math.round(props.crop.height)}
          </Text>
        </View>
      </View>
      {corners.map((corner) => {
        const west = corner === 'nw' || corner === 'sw'
        const north = corner === 'nw' || corner === 'ne'
        const handleLeft = (west ? left : left + cropWidth) - 14
        const handleTop = (north ? top : top + cropHeight) - 14
        return (
          <View
            key={corner}
            {...cornerResponder(corner).panHandlers}
            accessibilityLabel={'拖动' + (north ? '上' : '下') + (west ? '左' : '右') + '角调整裁剪'}
            style={{
              position: 'absolute',
              left: handleLeft,
              top: handleTop,
              width: 28,
              height: 28,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff', borderWidth: 2, borderColor: 'rgba(0,0,0,0.45)' }} />
          </View>
        )
      })}
    </View>
  )
}

function clampCropValue(rect: CropRect, maxWidth: number, maxHeight: number): CropRect {
  const width = clamp(Math.round(rect.width), 1, maxWidth)
  const height = clamp(Math.round(rect.height), 1, maxHeight)
  const x = clamp(Math.round(rect.x), 0, Math.max(0, maxWidth - width))
  const y = clamp(Math.round(rect.y), 0, Math.max(0, maxHeight - height))
  return { x, y, width, height }
}
