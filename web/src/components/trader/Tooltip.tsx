import { useEffect, useRef, useState } from 'react'

interface TooltipProps {
  content: string
  children: React.ReactNode
}

export function Tooltip({ content, children }: TooltipProps) {
  const [show, setShow] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!show) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setShow(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShow(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [show])

  return (
    <div className="relative inline-block" ref={rootRef}>
      <div
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onClick={() => setShow(!show)}
      >
        {children}
      </div>
      {show && (
        <div
          className="absolute z-10 px-3 py-2 text-sm rounded-lg shadow-lg w-64 left-1/2 transform -translate-x-1/2 bottom-full mb-2"
          style={{
            background: 'var(--panel-bg)',
            color: 'var(--text-primary)',
            border: '1px solid var(--panel-border)',
          }}
        >
          {content}
          <div
            className="absolute left-1/2 transform -translate-x-1/2 top-full"
            style={{
              width: 0,
              height: 0,
              borderLeft: '6px solid transparent',
              borderRight: '6px solid transparent',
              borderTop: '6px solid var(--panel-bg)',
            }}
          />
        </div>
      )}
    </div>
  )
}
