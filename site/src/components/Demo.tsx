import { DEMOS, type DemoId } from '../demos'

/**
 * Lugar de uma demo do stageshow. No HTML pré-renderizado vai o pôster (PNG);
 * no navegador, src/entry-client.ts monta a cena viva quando ela se aproxima
 * da tela. O Stage do kit pausa fora da tela, mostra o pôster com movimento
 * reduzido e usa o desenho compacto abaixo de 720 px de largura.
 */
export function Demo({ id, caption, priority, fade }: { id: DemoId; caption?: string; priority?: boolean; fade?: boolean }) {
  const d = DEMOS[id]
  const descId = `demo-${id}-desc`
  return (
    <figure className={`demo${fade ? ' demo--fade' : ''}`}>
      <div
        className="demo__stage"
        data-demo={id}
        role="img"
        aria-label={d.label}
        aria-describedby={descId}
        style={
          {
            '--ratio': `${d.wide.width} / ${d.wide.height}`,
            '--ratio-compact': `${d.compact.width} / ${d.compact.height}`,
            maxWidth: undefined,
            '--w': `${d.wide.width}px`,
            '--wc': `${d.compact.width}px`,
          } as React.CSSProperties
        }
      >
        <picture>
          <source media="(max-width: 783.98px)" srcSet={`/vou/posters/${id}-compact.png`} />
          <img
            src={`/vou/posters/${id}.png`}
            alt=""
            width={d.wide.width}
            height={d.wide.height}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            {...(priority ? { fetchpriority: 'high' } : {})}
          />
        </picture>
      </div>
      <p id={descId} className="sr-only">
        {d.description}
      </p>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}
