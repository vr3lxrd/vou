// O HTML vem pronto do build. Aqui só há o que precisa do navegador:
// tema, navegação, botões de copiar e as demos do stageshow (sob demanda).
import './styles/main.css'
import type { DemoId } from './demos'

const root = document.documentElement

// ---- tema ------------------------------------------------------------------
const dark = matchMedia('(prefers-color-scheme: dark)')
function currentTheme(): 'light' | 'dark' {
  const t = root.dataset.theme
  return t === 'light' || t === 'dark' ? t : dark.matches ? 'dark' : 'light'
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')) {
  const sync = () => btn.setAttribute('aria-pressed', String(currentTheme() === 'dark'))
  sync()
  dark.addEventListener('change', sync)
  btn.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark'
    root.dataset.theme = next
    try {
      localStorage.setItem('vou-site-theme', next)
    } catch {
      /* modo privado */
    }
    sync()
  })
}

// ---- navegação: borda ao rolar e tópico atual -------------------------------
const nav = document.querySelector<HTMLElement>('[data-nav]')
const onScroll = () => nav?.toggleAttribute('data-scrolled', scrollY > 4)
addEventListener('scroll', onScroll, { passive: true })
onScroll()

const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-spy]')]
const sections = links.map((a) => document.getElementById(a.dataset.spy!)).filter((s): s is HTMLElement => !!s)
function spy() {
  const line = (nav?.offsetHeight ?? 60) + innerHeight * 0.25
  let current: string | null = null
  for (const s of sections) if (s.getBoundingClientRect().top <= line) current = s.id
  if (innerHeight + scrollY >= document.body.scrollHeight - 4 && sections.length) current = sections[sections.length - 1].id
  for (const a of links) {
    if (a.dataset.spy === current) a.setAttribute('aria-current', 'true')
    else a.removeAttribute('aria-current')
  }
}
if (sections.length) {
  addEventListener('scroll', spy, { passive: true })
  addEventListener('resize', spy)
  spy()
}

// ---- copiar ------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>('[data-copy]')
  if (!btn) return
  try {
    await navigator.clipboard.writeText(btn.dataset.copy ?? '')
    btn.setAttribute('data-copied', '')
    const status = btn.querySelector('.done')
    status?.setAttribute('role', 'status')
    setTimeout(() => btn.removeAttribute('data-copied'), 1600)
  } catch {
    /* sem permissão de área de transferência */
  }
})

// ---- demos -----------------------------------------------------------------
const SCENES: Record<DemoId, () => Promise<{ default: () => JSX.Element }>> = {
  'editor-v2': () => import('./scenes/editor-v2/index'),
  compilador: () => import('./scenes/compilador/index'),
  'release-aws': () => import('./scenes/release-aws/index'),
}

async function mount(el: HTMLElement) {
  const id = el.dataset.demo as DemoId
  const [{ createElement }, { createRoot }, scene] = await Promise.all([import('react'), import('react-dom/client'), SCENES[id]()])
  const host = document.createElement('div')
  // a cena é ilustração: o nome e a descrição ficam no role="img" de fora
  host.setAttribute('aria-hidden', 'true')
  host.inert = true
  el.append(host)
  createRoot(host).render(createElement(scene.default))
  // o Stage mede o contêiner no primeiro quadro; só então o pôster sai
  requestAnimationFrame(() => requestAnimationFrame(() => el.setAttribute('data-live', '')))
}

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      io.unobserve(e.target)
      void mount(e.target as HTMLElement)
    }
  },
  { rootMargin: '400px 0px' },
)
for (const el of document.querySelectorAll<HTMLElement>('[data-demo]')) io.observe(el)
