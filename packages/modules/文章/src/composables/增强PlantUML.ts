// PlantUML 图表增强：明暗主题切换、加载失败重试、缩放拖拽与全屏查看。

const 最小缩放 = 0.5
const 最大缩放 = 5
const 缩放步进 = 1.2

interface 缩放状态 {
  scale: number
  x: number
  y: number
}

interface 图表交互 {
  image: HTMLImageElement
  state: 缩放状态
  apply: () => void
}

const 已绑定图片 = new WeakSet<HTMLImageElement>()
const 图表交互状态 = new WeakMap<HTMLElement, 图表交互>()
const 交互中止控制器 = new WeakMap<HTMLElement, AbortController>()
const 全屏浮层集合 = new Set<HTMLElement>()
let 已安装主题观察 = false

function 安装PlantUML主题观察() {
  if (已安装主题观察 || typeof document === 'undefined') {
    return
  }
  已安装主题观察 = true
  const observer = new MutationObserver(() => {
    同步PlantUML主题()
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
}

function 同步PlantUML主题() {
  if (typeof document === 'undefined') {
    return
  }
  const isDark = document.documentElement.classList.contains('dark')
  document.querySelectorAll<HTMLImageElement>('.plantuml-image, .plantuml-fs-image').forEach((image) => {
    const light = image.dataset.lightSrc || ''
    const dark = image.dataset.darkSrc || light
    const next = isDark ? dark : light
    if (next && image.getAttribute('src') !== next) {
      image.setAttribute('src', next)
    }
  })
}

export function 增强PlantUML(container: HTMLElement) {
  if (typeof document === 'undefined') {
    return
  }
  安装PlantUML主题观察()
  container.querySelectorAll<HTMLElement>('.plantuml-diagram-container').forEach((element) => {
    初始化PlantUML容器(element)
  })
  同步PlantUML主题()
}

function 初始化PlantUML容器(container: HTMLElement) {
  const image = container.querySelector<HTMLImageElement>('.plantuml-image')
  if (!image) {
    return
  }
  绑定PlantUML图片(image, container)
}

function 绑定PlantUML图片(image: HTMLImageElement, container: HTMLElement) {
  if (已绑定图片.has(image)) {
    return
  }
  已绑定图片.add(image)
  image.draggable = false

  const 加载成功 = () => {
    if (container.dataset.plantumlErrorShown === 'true') {
      return
    }
    初始化PlantUML交互(container, image)
  }
  image.addEventListener('load', 加载成功)
  image.addEventListener('error', () => {
    显示PlantUML加载错误(container, image)
  })

  if (image.complete) {
    if (image.naturalWidth > 0) {
      queueMicrotask(加载成功)
    } else if (image.getAttribute('src')) {
      显示PlantUML加载错误(container, image)
    }
  }
}

function 清除PlantUML交互(container: HTMLElement) {
  交互中止控制器.get(container)?.abort()
  交互中止控制器.delete(container)
  图表交互状态.delete(container)
  container.querySelector('.plantuml-controls')?.remove()
  delete container.dataset.plantumlInteractionInit
}

function 显示PlantUML加载错误(container: HTMLElement, sourceImage: HTMLImageElement) {
  if (container.dataset.plantumlErrorShown === 'true') {
    return
  }
  container.dataset.plantumlErrorShown = 'true'
  const wrapper = container.querySelector<HTMLElement>('.plantuml-wrapper')
  if (!wrapper) {
    return
  }
  清除PlantUML交互(container)
  wrapper.innerHTML = ''

  const errorBox = document.createElement('div')
  errorBox.className = 'plantuml-error'
  const message = document.createElement('p')
  message.textContent = 'PlantUML 图表加载失败，请检查网络或服务器状态'
  const retryButton = document.createElement('button')
  retryButton.type = 'button'
  retryButton.textContent = '重试'
  retryButton.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    重试PlantUML图表(container, sourceImage)
  })
  errorBox.appendChild(message)
  errorBox.appendChild(retryButton)
  wrapper.appendChild(errorBox)
}

function 重试PlantUML图表(container: HTMLElement, sourceImage: HTMLImageElement) {
  const wrapper = container.querySelector<HTMLElement>('.plantuml-wrapper')
  if (!wrapper) {
    return
  }
  delete container.dataset.plantumlErrorShown
  清除PlantUML交互(container)
  wrapper.innerHTML = ''

  const image = document.createElement('img')
  image.className = 'plantuml-image'
  image.alt = sourceImage.alt || 'PlantUML 图表'
  image.loading = 'lazy'
  image.decoding = 'async'
  for (const attribute of ['data-light-src', 'data-dark-src']) {
    const value = sourceImage.getAttribute(attribute)
    if (value) {
      image.setAttribute(attribute, value)
    }
  }
  wrapper.appendChild(image)
  绑定PlantUML图片(image, container)
  同步PlantUML主题()
}

function 初始化PlantUML交互(container: HTMLElement, image: HTMLImageElement) {
  const 当前交互 = 图表交互状态.get(container)
  if (当前交互?.image === image) {
    return
  }
  if (当前交互) {
    清除PlantUML交互(container)
  }
  if (image.naturalWidth === 0) {
    return
  }

  const controller = new AbortController()
  const signal = controller.signal
  const state: 缩放状态 = { scale: 1, x: 0, y: 0 }
  const apply = () => {
    image.style.transformOrigin = 'center center'
    image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`
  }
  const clampScale = (next: number) => Math.min(最大缩放, Math.max(最小缩放, next))
  const reset = () => {
    state.scale = 1
    state.x = 0
    state.y = 0
    apply()
  }
  const zoomBy = (factor: number, originX?: number, originY?: number) => {
    const previous = state.scale
    const next = clampScale(previous * factor)
    if (next === previous) {
      return
    }
    if (typeof originX === 'number' && typeof originY === 'number') {
      const rect = image.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const ratio = next / previous
      state.x -= (originX - centerX) * (ratio - 1)
      state.y -= (originY - centerY) * (ratio - 1)
    }
    state.scale = next
    apply()
  }

  const controls = document.createElement('div')
  controls.className = 'plantuml-controls'
  const buttons = [
    { label: '+', title: '放大', action: () => zoomBy(缩放步进) },
    { label: '\u2212', title: '缩小', action: () => zoomBy(1 / 缩放步进) },
    { label: '\u21BA', title: '重置', action: reset },
    { label: '\u26F6', title: '全屏', action: () => 打开PlantUML全屏(image) },
  ]
  buttons.forEach((item) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'plantuml-ctrl-btn'
    button.textContent = item.label
    button.title = item.title
    button.setAttribute('aria-label', item.title)
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      item.action()
    })
    controls.appendChild(button)
  })
  container.appendChild(controls)

  let isDragging = false
  let startX = 0
  let startY = 0
  let startTranslateX = 0
  let startTranslateY = 0
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.button !== 0) {
      return
    }
    if ((event.target as Element | null)?.closest('.plantuml-controls')) {
      return
    }
    isDragging = true
    startX = event.clientX
    startY = event.clientY
    startTranslateX = state.x
    startTranslateY = state.y
    container.setPointerCapture?.(event.pointerId)
    container.style.cursor = 'grabbing'
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!isDragging) {
      return
    }
    state.x = startTranslateX + (event.clientX - startX)
    state.y = startTranslateY + (event.clientY - startY)
    apply()
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!isDragging) {
      return
    }
    isDragging = false
    if (container.hasPointerCapture?.(event.pointerId)) {
      container.releasePointerCapture(event.pointerId)
    }
    container.style.cursor = ''
  }
  container.addEventListener('pointerdown', onPointerDown, { signal })
  container.addEventListener('pointermove', onPointerMove, { signal })
  container.addEventListener('pointerup', onPointerUp, { signal })
  container.addEventListener('pointercancel', onPointerUp, { signal })
  container.addEventListener('dblclick', (event) => {
    if ((event.target as Element | null)?.closest('.plantuml-controls')) {
      return
    }
    if (state.scale !== 1) {
      reset()
    } else {
      zoomBy(缩放步进 * 缩放步进, event.clientX, event.clientY)
    }
  }, { signal })

  交互中止控制器.set(container, controller)
  图表交互状态.set(container, { image, state, apply })
  container.dataset.plantumlInteractionInit = 'true'
  apply()
}

function 打开PlantUML全屏(sourceImage: HTMLImageElement) {
  const overlay = document.createElement('div')
  overlay.className = 'plantuml-fullscreen-overlay'
  const content = document.createElement('div')
  content.className = 'plantuml-fs-content'
  const image = document.createElement('img')
  image.className = 'plantuml-fs-image'
  image.src = sourceImage.currentSrc || sourceImage.src
  image.alt = sourceImage.alt || 'PlantUML 图表'
  image.draggable = false
  image.dataset.lightSrc = sourceImage.dataset.lightSrc || ''
  image.dataset.darkSrc = sourceImage.dataset.darkSrc || ''
  content.appendChild(image)

  const fsControls = document.createElement('div')
  fsControls.className = 'plantuml-fs-controls'
  const state: 缩放状态 = { scale: 1, x: 0, y: 0 }
  const apply = () => {
    image.style.transformOrigin = 'center center'
    image.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`
  }
  const zoom = (factor: number, originX?: number, originY?: number) => {
    const previous = state.scale
    const next = Math.min(最大缩放, Math.max(最小缩放, previous * factor))
    if (next === previous) {
      return
    }
    if (typeof originX === 'number' && typeof originY === 'number') {
      const rect = image.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const ratio = next / previous
      state.x -= (originX - centerX) * (ratio - 1)
      state.y -= (originY - centerY) * (ratio - 1)
    }
    state.scale = next
    apply()
  }
  const reset = () => {
    state.scale = 1
    state.x = 0
    state.y = 0
    apply()
  }

  let 已关闭 = false
  let 断开观察: (() => void) | null = null
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      close()
    }
  }
  const close = () => {
    if (已关闭) {
      return
    }
    已关闭 = true
    document.removeEventListener('keydown', onKeyDown)
    断开观察?.()
    断开观察 = null
    overlay.remove()
    全屏浮层集合.delete(overlay)
  }

  const fsButtons = [
    { label: '+', title: '放大', action: () => zoom(缩放步进) },
    { label: '\u2212', title: '缩小', action: () => zoom(1 / 缩放步进) },
    { label: '\u21BA', title: '重置', action: reset },
    { label: '\u2715', title: '关闭', action: close },
  ]
  fsButtons.forEach((item) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'plantuml-ctrl-btn'
    button.textContent = item.label
    button.title = item.title
    button.setAttribute('aria-label', item.title)
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      item.action()
    })
    fsControls.appendChild(button)
  })

  content.addEventListener('wheel', (event) => {
    event.preventDefault()
    zoom(event.deltaY < 0 ? 缩放步进 : 1 / 缩放步进, event.clientX, event.clientY)
  }, { passive: false })

  let isDragging = false
  let startX = 0
  let startY = 0
  let startTranslateX = 0
  let startTranslateY = 0
  content.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) {
      return
    }
    isDragging = true
    startX = event.clientX
    startY = event.clientY
    startTranslateX = state.x
    startTranslateY = state.y
    content.setPointerCapture?.(event.pointerId)
  })
  content.addEventListener('pointermove', (event) => {
    if (!isDragging) {
      return
    }
    state.x = startTranslateX + (event.clientX - startX)
    state.y = startTranslateY + (event.clientY - startY)
    apply()
  })
  const endDrag = (event: PointerEvent) => {
    if (!isDragging) {
      return
    }
    isDragging = false
    if (content.hasPointerCapture?.(event.pointerId)) {
      content.releasePointerCapture(event.pointerId)
    }
  }
  content.addEventListener('pointerup', endDrag)
  content.addEventListener('pointercancel', endDrag)

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      close()
    }
  })

  overlay.appendChild(content)
  overlay.appendChild(fsControls)
  document.body.appendChild(overlay)
  全屏浮层集合.add(overlay)
  document.addEventListener('keydown', onKeyDown)

  // 路由切换卸载正文后，自动关闭已失去来源图片的全屏浮层。
  const mutationObserver = new MutationObserver(() => {
    if (!sourceImage.isConnected) {
      close()
    }
  })
  mutationObserver.observe(document.body, { childList: true, subtree: true })
  断开观察 = () => mutationObserver.disconnect()

  apply()
}
