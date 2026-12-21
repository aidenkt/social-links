'use client'

import { useLayoutEffect } from 'react'

/**
 * iPhone Safari (iOS 26) draws the page under its status bar and bottom bar only from page that
 * scrolls, and only once the page has moved off the very top: a pinned (position:fixed) layer like
 * the Background, or a page resting at scroll 0, gets one flat color sampled into each bar instead.
 * So when the page fits on one screen it gets a strip of extra page above and below (--edge, as
 * body padding in globals.css) and rests scrolled past the top strip. The root can't be scrolled
 * by hand, so it still reads as one screen. Taller pages scroll as usual. Same as aidenkt.com and
 * akt.gg. While html.edge-rest is set the Background sits on the body instead of the screen, so it
 * covers both strips.
 */
const EDGE = 140

export default function EdgeRest() {
  useLayoutEffect(() => {
    const iOS =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (!iOS) return

    const root = document.documentElement
    const body = document.body
    root.style.setProperty('--edge', `${EDGE}px`)
    root.classList.add('edge')
    const restoration = history.scrollRestoration
    history.scrollRestoration = 'manual'

    // edgeRestEarlyScript (layout.tsx) may already have set it before the first paint.
    let resting = root.classList.contains('edge-rest')
    const rest = () => {
      if (resting && window.scrollY >= 0 && window.scrollY !== EDGE) window.scrollTo(0, EDGE)
    }
    const fits = () => root.scrollHeight - (resting ? 2 * EDGE : 0) <= window.innerHeight + 2
    const check = () => {
      const want = fits()
      if (want === resting) {
        rest()
        return
      }
      resting = want
      root.classList.toggle('edge-rest', want)
      if (want) rest()
      else window.scrollTo(0, 0)
    }

    check()
    const observer = new ResizeObserver(check)
    observer.observe(body)
    window.addEventListener('resize', check)
    window.addEventListener('load', check)
    window.addEventListener('pageshow', check)
    window.addEventListener('scroll', rest, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', check)
      window.removeEventListener('load', check)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('scroll', rest)
      root.classList.remove('edge', 'edge-rest')
      root.style.removeProperty('--edge')
      history.scrollRestoration = restoration
      window.scrollTo(0, 0)
    }
  }, [])

  return null
}
