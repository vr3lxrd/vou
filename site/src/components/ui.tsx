import { ArrowUpRight, Check, Copy } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Snippet } from '../lib/data'
import { repo } from '../lib/repo'

export function SectionHead({ n, eyebrow, title, children }: { n: string; eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="section__head">
      <p className="eyebrow">
        <span className="num">{n}</span> {eyebrow}
      </p>
      <h2>{title}</h2>
      {children && <p className="lead">{children}</p>}
    </header>
  )
}

export function BlockHead({ id, title, children }: { id?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="block__head">
      <h3 id={id}>{title}</h3>
      {children && <p>{children}</p>}
    </header>
  )
}

/** Bloco de código já destacado no build (shiki), com botão de copiar. */
export function CodeBlock({ s, title, wrap, max }: { s: Snippet; title?: string; wrap?: boolean; max?: number }) {
  return (
    <figure className={`code${wrap ? ' code--wrap' : ''}`} style={max ? ({ '--code-max': `${max}px` } as React.CSSProperties) : undefined}>
      <figcaption className="code__bar">
        <span>{title ?? s.title}</span>
        <button type="button" className="copy" data-copy={s.code} aria-label={`Copiar ${title ?? s.title}`}>
          <span className="idle">
            <Copy size={14} aria-hidden /> Copiar
          </span>
          <span className="done" aria-hidden>
            <Check size={14} /> Copiado
          </span>
        </button>
      </figcaption>
      <div dangerouslySetInnerHTML={{ __html: s.html }} />
    </figure>
  )
}

/** Link para um arquivo do repositório no GitHub (registrado para a verificação de links). */
export function RepoLink({ path, children, arrow }: { path: string; children?: ReactNode; arrow?: boolean }) {
  return (
    <a href={repo(path)}>
      {children ?? <code>{path}</code>}
      {arrow && <ArrowUpRight size={14} aria-hidden style={{ verticalAlign: '-2px', marginLeft: 2 }} />}
    </a>
  )
}

/** Diagrama Mermaid pré-renderizado (SVG inline com as cores do tema). */
export function Diagram({ svg, title, caption, source, min }: { svg: string; title: string; caption?: ReactNode; source: string; min?: number }) {
  const vb = /viewBox="[\d.]+ [\d.]+ ([\d.]+) [\d.]+"/.exec(svg)
  const natural = vb ? Math.ceil(Number(vb[1])) : undefined
  const clean = svg.replace(/^<!--[^>]*-->\s*/, '').replace('<svg ', `<svg role="img" aria-label="${title.replace(/"/g, '&quot;')}" `)
  return (
    <figure className="diagram" style={min ? ({ '--diagram-min': `${min}px` } as React.CSSProperties) : undefined}>
      <div className="diagram__scroll" tabIndex={min ? 0 : undefined} aria-label={min ? `${title} (role para os lados)` : undefined} role={min ? 'region' : undefined}>
        <div className="diagram__svg" style={natural ? ({ '--natural': `${natural}px` } as React.CSSProperties) : undefined} dangerouslySetInnerHTML={{ __html: clean }} />
      </div>
      <figcaption>
        <span>{caption ?? title}</span>
        <RepoLink path={source} arrow>
          Fonte em Mermaid
        </RepoLink>
      </figcaption>
    </figure>
  )
}
