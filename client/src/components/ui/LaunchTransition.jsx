import { useEffect } from 'react'

export default function LaunchTransition() {
  useEffect(() => {
    const launch = document.getElementById('launch')
    if (!launch) return
    const flight = launch.querySelector('.launch-flight')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !flight.animate) {
      launch.remove()
      return
    }

    const elapsed = flight.firstElementChild.getAnimations()[0]?.currentTime ?? 0
    const start = setTimeout(() => {
      const target = document.querySelector('.site-header .brand-mark, .side-brand .brand-mark')
      const end = target?.getBoundingClientRect()
      const box = flight.getBoundingClientRect()
      const visible = end && end.width && end.left >= 0 && end.top >= 0 && end.bottom <= innerHeight
      const x = visible ? end.left + end.width / 2 - box.left - box.width / 2 : 0
      const y = visible ? end.top + end.height / 2 - box.top - box.height / 2 : -30
      launch.classList.add('ready')
      const animation = flight.animate([
        { transform: 'none', opacity: 1 },
        { transform: 'translateY(6px) scale(1.04)', offset: .16 },
        { transform: `translate(${x}px,${y}px) scale(${visible ? end.width / box.width : .55})`, opacity: visible ? 1 : 0 }
      ], { duration: 640, easing: 'cubic-bezier(.55,0,.18,1)', fill: 'forwards' })
      animation.onfinish = () => launch.remove()
    }, Math.max(0, 1020 - elapsed))
    return () => clearTimeout(start)
  }, [])
  return null
}
