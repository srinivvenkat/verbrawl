import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet(p: { title: string; onClose?: () => void; children: ReactNode; actions?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.focus()
  }, [])
  return (
    <div className="veil">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={p.title} tabIndex={-1} ref={box}
        onKeyDown={(e) => e.key === 'Escape' && p.onClose?.()}>
        <h2>{p.title}</h2>
        <div className="body">{p.children}</div>
        <div className="buttons">
          {p.actions}
          {p.onClose && <button className={p.actions ? 'plain' : 'go'} onClick={p.onClose}>Close</button>}
        </div>
      </div>
    </div>
  )
}
