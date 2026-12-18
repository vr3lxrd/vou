import { renderToStaticMarkup } from 'react-dom/server'
import { App, NotFound } from './App'
import { data } from './lib/data'
import { usedRepoPaths } from './lib/repo'

const DESCRIPTION =
  'vou: motor de decisão declarativo. Políticas em YAML/JSON, testadas e compiladas num binário Go estático com POST /decide. O que é, arquitetura de deploy na AWS e parte técnica.'

function head(title: string): string {
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${DESCRIPTION}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${DESCRIPTION}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="https://vr3lxrd.github.io/vou/" />`,
    `<meta property="og:image" content="https://vr3lxrd.github.io/vou/posters/editor-v2.png" />`,
    `<link rel="canonical" href="https://vr3lxrd.github.io/vou/" />`,
  ].join('\n    ')
}

export function render() {
  return {
    home: { head: head('vou · motor de decisão declarativo'), html: renderToStaticMarkup(<App />) },
    notFound: { head: head('Página não encontrada · vou'), html: renderToStaticMarkup(<NotFound />) },
    repoPaths: usedRepoPaths(),
    generatedAt: data.generatedAt,
  }
}
