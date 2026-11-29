export interface LegacyCopyTextArea {
  value: string
  style: Pick<CSSStyleDeclaration, 'position' | 'opacity'>
  select: () => void
  remove: () => void
}

export interface LegacyCopyDocument<T extends LegacyCopyTextArea = LegacyCopyTextArea> {
  createTextarea: () => T
  appendTextarea: (textarea: T) => void
  execCopy: () => boolean
}

export function legacyCopyText<T extends LegacyCopyTextArea>(text: string, documentRef: LegacyCopyDocument<T>) {
  const textarea = documentRef.createTextarea()
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  documentRef.appendTextarea(textarea)
  try {
    textarea.select()
    return documentRef.execCopy()
  } finally {
    textarea.remove()
  }
}

export async function writeClipboardText(text: string, html?: string) {
  const clipboard = navigator.clipboard
  if (window.isSecureContext && clipboard) {
    if (html && typeof ClipboardItem === 'function' && typeof clipboard.write === 'function') {
      try {
        await clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })])
        return
      } catch {
        // Rich clipboard support can differ from plain text support.
      }
    }
    try {
      await clipboard.writeText(text)
      return
    } catch {
      // A browser may still allow a user-initiated legacy copy.
    }
  }

  const focused = document.activeElement
  try {
    const copied = legacyCopyText(text, {
      createTextarea: () => {
        const textarea = document.createElement('textarea')
        textarea.readOnly = true
        textarea.tabIndex = -1
        textarea.style.inset = '0 auto auto 0'
        return textarea
      },
      appendTextarea: textarea => document.body.appendChild(textarea),
      execCopy: () => document.execCommand('copy')
    })
    if (!copied) throw new Error('Legacy copy command was rejected')
  } finally {
    if (focused instanceof HTMLElement && document.activeElement !== focused) {
      focused.focus({ preventScroll: true })
    }
  }
}
