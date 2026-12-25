// The wreath at the top of the browser panel shows what Claudius is doing.
import { Wreath } from '/feel.js'
const c = document.getElementById('wreath'), g = c.getContext('2d'), size = 52, px = Math.max(2, devicePixelRatio || 1) * size, w = new Wreath(), calm = w.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; c.width = c.height = px
const MOOD = { ready: 'rest', working: 'working', paused: 'paused', listening: 'listening', stopped: 'closed', closed: 'closed', connecting: 'closed' }; let running = false, last = 0, until = 0
const draw = () => { g.setTransform(px / size, 0, 0, px / size, 0, 0); g.clearRect(0, 0, size, size); g.translate(size / 2, size / 2); w.draw(g, size) }
function tick(t) { w.step(Math.min(0.05, Math.max(0, (t - last) / 1000))); last = t; draw(); if (['working', 'asking'].includes(w.mood) || t < until) requestAnimationFrame(tick); else running = false }
function set() {
  const mood = !document.getElementById('ask').hidden ? 'asking' : MOOD[document.body.dataset.state] ?? 'rest'; if (mood === w.mood && until) return
  w.set(mood); if (calm) { for (let i = 0; i < 90; i++) w.step(1 / 60); until = 1; return draw() }
  until = performance.now() + 1200; if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick) }
}
new MutationObserver(set).observe(document.body, { attributes: true, attributeFilter: ['data-state', 'hidden'], subtree: true }); set()
