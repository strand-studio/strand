import { notify } from './notify'

/**
 * Copy text to clipboard and show a toast notification.
 */
export async function copyWithToast(text: string, successMsg = 'Copied') {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      // Fallback: create temporary textarea for copy
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.left = '-9999px'
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    notify.success(successMsg)
    return true
  } catch (err) {
    console.error('Clipboard copy failed:', err)
    notify.error('Copy failed')
    return false
  }
}

function execCommandCopy(text: string): boolean {
  const el = document.createElement('textarea')
  el.value = text
  el.setAttribute('readonly', '')
  el.style.position = 'fixed'
  el.style.left = '-9999px'
  document.body.appendChild(el)
  el.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(el)
  }
}

/**
 * Copy without toasts. The async Clipboard API can stay pending in embedded
 * webviews without focus, so it is raced against a short timeout before
 * falling back to execCommand.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator?.clipboard?.writeText) {
    try {
      const ok = await Promise.race([
        navigator.clipboard.writeText(text).then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 800)),
      ])
      if (ok) return true
    } catch {
      // fall through to execCommand
    }
  }
  return execCommandCopy(text)
}

export default { copyWithToast, copyText }
