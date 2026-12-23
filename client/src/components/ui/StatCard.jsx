import { useEffect, useState } from 'react'

function CountValue({ value }) {
  const [display, setDisplay] = useState(value)
  useEffect(() => {
    if (typeof value !== 'number' || typeof display !== 'number' || value === display) {
      setDisplay(value)
      return undefined
    }
    const from = display
    const started = performance.now()
    const frame = (now) => {
      const progress = Math.min(1, (now - started) / 520)
      const eased = 1 - (1 - progress) ** 3
      setDisplay(Math.round(from + (value - from) * eased))
      if (progress < 1) requestAnimationFrame(frame)
    }
    const id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [value])
  return <>{display}</>
}

export default function StatCard({ icon: Icon, label, value, hint, tone = 'violet' }) { return <article className="stat-card"><div className={`stat-icon ${tone}`}><Icon /></div><span className="stat-label">{label}</span><strong className="stat-value"><CountValue value={value} /></strong><span className="stat-hint">{hint}</span></article> }
