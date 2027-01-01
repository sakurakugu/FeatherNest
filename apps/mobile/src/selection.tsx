import React, { useEffect, useState } from 'react'
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from './ui'

/** 选择范围跟随当前列表。取消最后一项时直接退出多选。 */
export function useCardSelection(ids: string[], busy: boolean) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const selecting = selected.size > 0
  const allSelected = selecting && ids.every((id) => selected.has(id))

  useEffect(() => {
    if (!selected.size) return
    const visible = new Set(ids)
    const next = [...selected].filter((id) => visible.has(id))
    if (next.length !== selected.size) setSelected(new Set(next))
  }, [ids, selected])

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /** 跨页审阅时只修改指定范围的选择。 */
  function setGroup(group: string[], checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of group) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function clear() {
    setSelected(new Set())
  }

  function cardProps(id: string, open?: () => void): PressableProps {
    return {
      delayLongPress: 400,
      accessibilityRole: selecting ? 'checkbox' : 'button',
      accessibilityState: selecting ? { checked: selected.has(id) } : undefined,
      accessibilityHint: selecting ? undefined : '长按进入多选',
      disabled: busy,
      onLongPress: () => toggle(id),
      onPress: selecting ? () => toggle(id) : open,
    }
  }

  return {
    selected,
    selecting,
    setGroup,
    clear,
    cardProps,
    menu: {
      busy,
      count: selected.size,
      allSelected,
      onToggleAll: () => setSelected(new Set(allSelected ? [] : ids)),
      onCancel: clear,
    },
  }
}

export function SelectionMark({ checked }: { checked: boolean }) {
  const { colors: c } = useTheme()
  return (
    <Ionicons
      name={checked ? 'checkbox' : 'square-outline'}
      size={22}
      color={checked ? c.primary : c.text}
    />
  )
}

type SelectionAction = {
  label: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  onPress: () => void
  danger?: boolean
  disabled?: boolean
}

export type SelectionMenuProps = {
  count: number
  busy: boolean
  allSelected: boolean
  selectAllLabel: string
  selectAllDisabled?: boolean
  onToggleAll: () => void
  onCancel: () => void
  actions: (SelectionAction | false)[]
  hint?: string
}

/** 浮在滚动区上方，按实际高度给列表末尾留出空间。 */
export function SelectionMenu({
  menu,
  bottom,
  onHeight,
}: {
  menu: SelectionMenuProps
  bottom: number
  onHeight: (height: number) => void
}) {
  const { colors: c } = useTheme()
  const actions = menu.actions.filter((action) => action !== false)
  const columns = Math.min(4, actions.length)

  useEffect(() => {
    Keyboard.dismiss()
    if (__DEV__) console.debug('[多选] 打开底部菜单')
    return () => {
      if (__DEV__) console.debug('[多选] 关闭底部菜单')
    }
  }, [])

  return (
    <View
      style={[styles.menu, { bottom: bottom + 12, backgroundColor: c.card, borderColor: c.border }]}
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    >
      <View style={styles.header}>
        <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontWeight: '600' }}>
          已选 {menu.count} 项
        </Text>
        <Button
          plain
          label={menu.allSelected ? '取消全选' : menu.selectAllLabel}
          disabled={menu.busy || menu.selectAllDisabled}
          onPress={menu.onToggleAll}
        />
        <Button plain label="取消多选" disabled={menu.busy} onPress={menu.onCancel} />
      </View>
      <ScrollView
        style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.actions}
      >
        {actions.map((action) => {
          const disabled = menu.busy || action.disabled
          const color = action.danger ? c.notification : c.primary
          return (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              disabled={disabled}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.action,
                { width: `${100 / columns}%`, opacity: disabled ? 0.4 : pressed ? 0.65 : 1 },
              ]}
            >
              <Ionicons name={action.icon} size={21} color={color} />
              <Text style={{ color, fontSize: 13, fontWeight: '500', textAlign: 'center' }}>
                {action.label}
              </Text>
            </Pressable>
          )
        })}
        {!!menu.hint && <Text style={[s.small, { color: c.text }]}>{menu.hint}</Text>}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    alignSelf: 'center',
    width: '94%',
    maxWidth: 540,
    maxHeight: '60%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderRadius: 22,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 8,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingVertical: 4 },
  action: { alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8 },
})
