// Composer ergonomics: a small Client-side enhancement for DSH's input card.
//
// 1. Keeps the bottom tool controls and the model/stop group on one row.
// 2. Makes the draft area four lines tall by default and lets its top edge be
//    dragged up/down to resize it. The chosen height is remembered locally.
// 3. Turns Alt+Enter into a line break. Stock DSH ignores Alt+Enter while
//    Enter sends, so we translate it into the editor's native Shift+Enter.
// 4. Keeps one computer-control control in the composer: the Windows-MCP
//    plugin's separate pill duplicates the computer-use plugin's own pill.
//
// The host does not expose semantic class names for the layout, so the style
// selectors are scoped to the composer's stable data attributes and CSS Module
// suffixes. Behaviour is attached through data attributes rather than class
// names so it survives CSS Module hashing.
// Wrap the whole client in a closure. The host may re-evaluate a client
// module (for example during hot reload), and top-level lexical bindings
// from an earlier evaluation would otherwise make the second run fail with
// "Identifier ... has already been declared".
;(() => {
const STYLE_ID = 'dsh-composer-single-row-style'
const HANDLE_ATTR = 'data-dsh-composer-resize-handle'
const HEIGHT_VAR = '--dsh-composer-user-height'
const DEFAULT_HEIGHT_VAR = '--dsh-composer-default-height'
const STORAGE_KEY = 'dsh-composer-tools.height.v1'
const RESIZING_CLASS = 'dsh-composer-resizing'
const DEFAULT_LINES = 4
const MAX_HEIGHT_PX = 640
const MIN_HEIGHT_PX = 36

const CSS = `
/* Keep the bottom tool controls and the model/stop group on one line. */
[data-composer-card] [class*="_row"] {
  flex-wrap: nowrap;
  gap: 6px;
  padding-left: 6px;
  padding-right: 6px;
}

/* Preserve each control's natural width; tighten only the spacing between
   the plugin-provided chips so the row fits without clipping any label. */
[data-composer-card] [class*="_row"] > [class*="_tools"] {
  flex: 0 0 auto;
  flex-wrap: nowrap;
  gap: 6px;
}

/* The model selector and the primary button belong to the same group. */
[data-composer-card] [class*="_row"] > [class*="_trailing"] {
  gap: 4px;
}

/* An empty activity slot must not reserve a gap between model and submit. */
[data-composer-card] [class*="_row"] > [class*="_trailing"] > [class*="_activity"]:empty {
  display: none;
}

/* One visible computer-control control is enough. The Windows-MCP plugin
   mounts its own session-grant switch next to the computer-use plugin's
   pill. Keep the latter, which controls the full Computer Use toolset, and
   hide only the redundant switch. The Windows-MCP bridge itself remains
   installed and unchanged. */
[data-composer-card] .dwmc-pill {
  display: none !important;
}

/* Draft area: four lines by default, adjustable height, internal scrolling. */
[data-composer-card] [data-input-scroll] {
  height: var(--dsh-composer-user-height, var(--dsh-composer-default-height, 100px));
  max-height: min(70vh, 640px);
}

/* A centred grip on the card's top edge. It is programmatically added after
   React's own children, so it never participates in their reconciliation. */
[${HANDLE_ATTR}] {
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  box-sizing: border-box;
  width: 72px;
  height: 12px;
  margin: 0;
  padding: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  border: 0;
  border-radius: 0 0 8px 8px;
  background: transparent;
  cursor: ns-resize;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  outline: none;
  z-index: 3;
}

[${HANDLE_ATTR}]::before {
  content: '';
  display: block;
  width: 32px;
  height: 4px;
  margin-top: 3px;
  border-radius: 999px;
  background: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.45));
  opacity: 0.8;
  transition: width 120ms ease, background-color 120ms ease, opacity 120ms ease;
}

[${HANDLE_ATTR}]:hover::before,
[${HANDLE_ATTR}].is-dragging::before {
  width: 46px;
  opacity: 1;
  background: var(--dsw-alias-state-business-primary, #2d7ff9);
}

[${HANDLE_ATTR}]:focus-visible::before {
  width: 46px;
  opacity: 1;
  background: var(--dsw-alias-state-business-primary, #2d7ff9);
  outline: 2px solid var(--dsw-alias-state-business-primary, #2d7ff9);
  outline-offset: 3px;
}

/* Scope the drag-time cursor and selection lock to the composer itself.
   A document-wide universal rule would restyle the app when dragging starts. */
.${RESIZING_CLASS},
.${RESIZING_CLASS} * {
  cursor: ns-resize !important;
  user-select: none !important;
  -webkit-user-select: none !important;
}
`

function readStoredHeight() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return null
    const value = Number.parseFloat(raw)
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function writeStoredHeight(value) {
  try {
    if (value === null) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, String(Math.round(value)))
  } catch {
    // Private storage can be unavailable; resizing still works for this page.
  }
}

function metricsFor(scroll) {
  const input = scroll.querySelector('[data-composer-input]') || scroll
  const style = window.getComputedStyle(input)
  let lineHeight = Number.parseFloat(style.lineHeight)
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) lineHeight = 24
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  const paddingBottom = Number.parseFloat(style.paddingBottom) || 0
  const minHeight = Math.max(MIN_HEIGHT_PX, lineHeight + paddingTop + paddingBottom)
  const maxHeight = Math.max(minHeight, Math.min(MAX_HEIGHT_PX, window.innerHeight * 0.7))
  return { lineHeight, paddingTop, minHeight, maxHeight }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

window.__ModuleLoader__.load({
  id: 'dsh-composer-comfort',
  factory() {
    return {
      apply(ctx) {
        ctx.effect(() => {
          document.getElementById(STYLE_ID)?.remove()
          const style = document.createElement('style')
          style.id = STYLE_ID
          style.textContent = CSS
          document.head.appendChild(style)

          let savedHeight = readStoredHeight()
          let drag = null
          let disposed = false
          let scheduled = false

          const applySavedHeight = () => {
            for (const scroll of document.querySelectorAll('[data-composer-card] [data-input-scroll]')) {
              if (savedHeight === null) scroll.style.removeProperty(HEIGHT_VAR)
              else scroll.style.setProperty(HEIGHT_VAR, `${Math.round(savedHeight)}px`)
            }
          }
          applySavedHeight()

          const persistHeight = (value) => {
            savedHeight = value === null ? null : Math.round(value)
            writeStoredHeight(savedHeight)
            applySavedHeight()
          }

          // Pure calculation: callers pass the height they already know. This
          // avoids forcing a synchronous layout during every pointer frame.
          const updateHandleAria = (handle, metrics, height) => {
            const lines = Math.max(1, Math.round((height - metrics.paddingTop) / metrics.lineHeight))
            const maxLines = Math.max(1, Math.floor((metrics.maxHeight - metrics.paddingTop) / metrics.lineHeight))
            handle.setAttribute('aria-valuemin', '1')
            handle.setAttribute('aria-valuemax', String(maxLines))
            handle.setAttribute('aria-valuenow', String(Math.min(lines, maxLines)))
            handle.setAttribute('aria-valuetext', `${lines} 行`)
          }

          const updateAllAria = () => {
            for (const handle of document.querySelectorAll(`[${HANDLE_ATTR}]`)) {
              const scroll = handle.closest('[data-composer-card]')?.querySelector('[data-input-scroll]')
              if (scroll) updateHandleAria(handle, metricsFor(scroll), scroll.getBoundingClientRect().height)
            }
          }

          const ensureHandles = () => {
            for (const card of document.querySelectorAll('[data-composer-card]')) {
              const scroll = card.querySelector('[data-input-scroll]')
              if (!scroll) continue
              const metrics = metricsFor(scroll)
              // Keep the default responsive to DSH's text-size preference.
              const defaultHeight = Math.round(metrics.paddingTop + metrics.lineHeight * DEFAULT_LINES)
              // Put the variables on the scroll box itself. Setting an
              // inherited custom property on <html> invalidates styles for
              // the whole DSH document on every drag frame.
              if (scroll.style.getPropertyValue(DEFAULT_HEIGHT_VAR) !== `${defaultHeight}px`) {
                scroll.style.setProperty(DEFAULT_HEIGHT_VAR, `${defaultHeight}px`)
              }
              if (drag && drag.scroll === scroll) {
                scroll.style.setProperty(HEIGHT_VAR, `${Math.round(drag.lastHeight)}px`)
              } else if (savedHeight === null) {
                scroll.style.removeProperty(HEIGHT_VAR)
              } else if (scroll.style.getPropertyValue(HEIGHT_VAR) !== `${Math.round(savedHeight)}px`) {
                scroll.style.setProperty(HEIGHT_VAR, `${Math.round(savedHeight)}px`)
              }
              let handle = null
              for (const child of card.children) {
                if (child.hasAttribute(HANDLE_ATTR)) {
                  handle = child
                  break
                }
              }
              if (handle === null) {
                handle = document.createElement('div')
                handle.setAttribute(HANDLE_ATTR, '')
                handle.setAttribute('role', 'separator')
                handle.setAttribute('aria-orientation', 'horizontal')
                handle.setAttribute('aria-label', '调整输入框高度')
                handle.setAttribute('tabindex', '0')
                handle.title = '上下拖动调整输入框高度；双击恢复默认四行；方向键微调'
                card.appendChild(handle)
              }
              updateHandleAria(handle, metrics, scroll.getBoundingClientRect().height)
            }
          }

          const scheduleEnsure = () => {
            if (scheduled || disposed) return
            scheduled = true
            queueMicrotask(() => {
              scheduled = false
              if (!disposed) ensureHandles()
            })
          }

          const onPointerDown = (event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return
            const target = event.target instanceof Element ? event.target.closest(`[${HANDLE_ATTR}]`) : null
            if (!target) return
            const card = target.closest('[data-composer-card]')
            const scroll = card?.querySelector('[data-input-scroll]')
            if (!scroll) return
            const startHeight = scroll.getBoundingClientRect().height
            const metrics = metricsFor(scroll)
            drag = {
              pointerId: event.pointerId,
              handle: target,
              card,
              scroll,
              startY: event.clientY,
              startHeight,
              lastHeight: startHeight,
              pendingHeight: null,
              frame: 0,
              moved: false,
              metrics,
            }
            event.preventDefault()
            event.stopPropagation()
            target.classList.add('is-dragging')
            card.classList.add(RESIZING_CLASS)
            try { target.setPointerCapture(event.pointerId) } catch { /* pointer capture is best-effort */ }
            updateHandleAria(target, metrics, startHeight)
          }

          const applyDragHeight = (current, next) => {
            if (next === null || next === Math.round(current.lastHeight)) return
            current.lastHeight = next
            if (Math.abs(next - Math.round(current.startHeight)) >= 1) current.moved = true
            // This property lives on the scroll box only; nothing outside the
            // composer is invalidated. No layout read follows the write.
            current.scroll.style.setProperty(HEIGHT_VAR, `${next}px`)
            updateHandleAria(current.handle, current.metrics, next)
          }

          // Pointer events can arrive faster than frames. Keep only the latest
          // position and apply it once before the next paint.
          const flushDragFrame = () => {
            const current = drag
            if (!current) return
            current.frame = 0
            const next = current.pendingHeight
            current.pendingHeight = null
            if (next !== null) applyDragHeight(current, next)
          }

          const onPointerMove = (event) => {
            if (!drag || event.pointerId !== drag.pointerId) return
            event.preventDefault()
            const raw = drag.startHeight + (drag.startY - event.clientY)
            drag.pendingHeight = Math.round(clamp(raw, drag.metrics.minHeight, drag.metrics.maxHeight))
            if (!drag.frame) drag.frame = requestAnimationFrame(flushDragFrame)
          }

          const finishDrag = (event) => {
            if (!drag || (event && event.pointerId !== drag.pointerId)) return
            const current = drag
            if (current.frame) {
              cancelAnimationFrame(current.frame)
              current.frame = 0
            }
            if (event && event.type === 'pointerup' && typeof event.clientY === 'number') {
              const raw = current.startHeight + (current.startY - event.clientY)
              current.pendingHeight = Math.round(clamp(raw, current.metrics.minHeight, current.metrics.maxHeight))
            }
            if (current.pendingHeight !== null) {
              applyDragHeight(current, current.pendingHeight)
              current.pendingHeight = null
            }
            drag = null
            current.handle.classList.remove('is-dragging')
            current.card.classList.remove(RESIZING_CLASS)
            try { current.handle.releasePointerCapture(current.pointerId) } catch { /* already released */ }
            if (current.moved) persistHeight(current.lastHeight)
            updateAllAria()
          }

          const resetHeight = () => {
            persistHeight(null)
            updateAllAria()
          }

          const onKeyDownCapture = (event) => {
            const target = event.target instanceof Element ? event.target : null
            if (target) {
              const handle = target.closest(`[${HANDLE_ATTR}]`)
              if (handle && !event.altKey && !event.ctrlKey && !event.metaKey) {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  const scroll = handle.closest('[data-composer-card]')?.querySelector('[data-input-scroll]')
                  if (!scroll) return
                  const metrics = metricsFor(scroll)
                  const current = Math.round(scroll.getBoundingClientRect().height)
                  const step = Math.round(metrics.lineHeight * (event.shiftKey ? 4 : 1))
                  const direction = event.key === 'ArrowUp' ? 1 : -1
                  const next = Math.round(clamp(current + direction * step, metrics.minHeight, metrics.maxHeight))
                  event.preventDefault()
                  event.stopPropagation()
                  if (next !== current) {
                    persistHeight(next)
                    updateAllAria()
                  }
                  return
                }
              }
            }

            // Alt+Enter: turn the stock no-op into the editor's native Shift+Enter
            // line-break path. AltGr and IME composition are left untouched.
            if (
              event.key === 'Enter'
              && event.altKey
              && !event.ctrlKey
              && !event.metaKey
              && !event.shiftKey
              && !event.isComposing
              && event.keyCode !== 229
              && !(typeof event.getModifierState === 'function' && event.getModifierState('AltGraph'))
              && !event.defaultPrevented
              && target
            ) {
              const editable = target.closest('[data-composer-card] [data-composer-input]')
              if (!editable) return
              event.preventDefault()
              event.stopImmediatePropagation()
              editable.dispatchEvent(new KeyboardEvent('keydown', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                location: 0,
                shiftKey: true,
                bubbles: true,
                cancelable: true,
                composed: true,
                view: window,
              }))
            }
          }

          const onDoubleClick = (event) => {
            const target = event.target instanceof Element ? event.target.closest(`[${HANDLE_ATTR}]`) : null
            if (!target) return
            event.preventDefault()
            event.stopPropagation()
            resetHeight()
          }

          const onResize = () => scheduleEnsure()
          const onBlur = () => finishDrag()

          document.addEventListener('pointerdown', onPointerDown, true)
          document.addEventListener('keydown', onKeyDownCapture, true)
          document.addEventListener('dblclick', onDoubleClick, true)
          window.addEventListener('pointermove', onPointerMove, { passive: false })
          window.addEventListener('pointerup', finishDrag)
          window.addEventListener('pointercancel', finishDrag)
          window.addEventListener('resize', onResize)
          window.addEventListener('blur', onBlur)

          const containsComposer = (node) => node instanceof Element
            && (node.matches('[data-composer-card]') || node.querySelector('[data-composer-card]') !== null)
          // Only a composer mount/remount matters. Chat streaming mutates the
          // DOM many times per second; rescanning the composer on every such
          // record was enough to make dragging stutter.
          const onMutations = (records) => {
            for (const record of records) {
              if (record.type !== 'childList') continue
              if (record.target instanceof Element && record.target.matches('[data-composer-card]')) {
                scheduleEnsure()
                return
              }
              for (const node of record.addedNodes) {
                if (containsComposer(node)) { scheduleEnsure(); return }
              }
              for (const node of record.removedNodes) {
                if (containsComposer(node)) { scheduleEnsure(); return }
              }
            }
          }
          const observer = new MutationObserver(onMutations)
          observer.observe(document.body, { childList: true, subtree: true })
          ensureHandles()


          return () => {
            disposed = true
            observer.disconnect()
            if (drag) {
              if (drag.frame) cancelAnimationFrame(drag.frame)
              drag.card.classList.remove(RESIZING_CLASS)
              drag.handle.classList.remove('is-dragging')
              drag = null
            }
            document.removeEventListener('pointerdown', onPointerDown, true)
            document.removeEventListener('keydown', onKeyDownCapture, true)
            document.removeEventListener('dblclick', onDoubleClick, true)
            window.removeEventListener('pointermove', onPointerMove, { passive: false })
            window.removeEventListener('pointerup', finishDrag)
            window.removeEventListener('pointercancel', finishDrag)
            window.removeEventListener('resize', onResize)
            window.removeEventListener('blur', onBlur)
            document.documentElement.classList.remove(RESIZING_CLASS)
            for (const card of document.querySelectorAll('[data-composer-card]')) card.classList.remove(RESIZING_CLASS)
            for (const scroll of document.querySelectorAll('[data-composer-card] [data-input-scroll]')) {
              scroll.style.removeProperty(HEIGHT_VAR)
              scroll.style.removeProperty(DEFAULT_HEIGHT_VAR)
            }
            for (const handle of document.querySelectorAll(`[${HANDLE_ATTR}]`)) handle.remove()
            style.remove()
          }
        }, 'dsh-composer-tools: single-row layout, resizable four-line composer, Alt+Enter line break')
      },
    }
  },
})
})()
