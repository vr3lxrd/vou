import { Fragment, type ReactNode } from 'react'

/** Markdown mínimo para textos lidos dos documentos: `código` e **negrito**. */
export function Md({ text }: { text: string }): ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
  return parts.map((p, i) =>
    p.startsWith('`') ? (
      <code key={i}>{p.slice(1, -1)}</code>
    ) : p.startsWith('**') ? (
      <strong key={i}>{p.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  )
}
