import { Github, Moon, MonitorPlay, Sun } from 'lucide-react'
import { EDITOR_URL, REPO_URL } from '../lib/repo'
import { RepoLink } from './ui'

const LINKS = [
  { href: '#o-que-e', long: 'O que é', short: 'O que é' },
  { href: '#deploy', long: 'Arquitetura de deploy', short: 'Deploy' },
  { href: '#tecnico', long: 'Parte técnica', short: 'Técnico' },
]

export function Nav({ home = '' }: { home?: string }) {
  return (
    <header className="nav" data-nav>
      <div className="wrap">
        <a className="brand" href={home || '#o-que-e'} aria-label="vou, início">
          vou<small>motor de decisão</small>
        </a>
        <nav aria-label="Tópicos">
          <ul className="nav__links">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={`${home}${l.href}`} data-spy={l.href.slice(1)}>
                  <span className="long">{l.long}</span>
                  <span className="short">{l.short}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="nav__actions">
          <a className="btn btn--small nav__cta" href={EDITOR_URL}>
            <MonitorPlay size={16} aria-hidden /> Abrir o editor
          </a>
          <a className="icon-btn" href={REPO_URL} aria-label="Repositório no GitHub">
            <Github size={19} aria-hidden />
          </a>
          <button type="button" className="icon-btn theme-toggle" data-theme-toggle aria-label="Alternar tema claro ou escuro">
            <Sun className="sun" size={18} aria-hidden />
            <Moon className="moon" size={18} aria-hidden />
          </button>
        </div>
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div>
          <strong>vou</strong> · motor de decisão declarativo (POC)
          <br />
          Demos feitas com o kit do{' '}
          <RepoLink path="site/src/stageshow/LICENSE">stageshow</RepoLink> (MIT, © 2026 Benji Taylor).
        </div>
        <nav aria-label="Rodapé">
          <a href={REPO_URL}>GitHub</a>
          <a href={EDITOR_URL}>Editor</a>
          <RepoLink path="README.md">README</RepoLink>
          <RepoLink path="docs/arquitetura/aws/README.md">Arquitetura AWS</RepoLink>
          <RepoLink path="bench/report.md">Relatório de carga</RepoLink>
        </nav>
      </div>
    </footer>
  )
}
