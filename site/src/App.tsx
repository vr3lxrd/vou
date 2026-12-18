import { Footer, Nav } from './components/Chrome'
import { Deploy } from './sections/Deploy'
import { Technical } from './sections/Technical'
import { Hero, WhatIs } from './sections/WhatIs'

export function App() {
  return (
    <>
      <a className="skip" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Nav />
      <main id="conteudo">
        <section id="o-que-e" aria-labelledby="top-title">
          <Hero />
          <WhatIs />
        </section>
        <Deploy />
        <Technical />
      </main>
      <Footer />
    </>
  )
}

export function NotFound() {
  return (
    <>
      <Nav home="/vou/" />
      <main id="conteudo" className="wrap notfound">
        <p className="code404">404</p>
        <h1>Página não encontrada</h1>
        <p>O endereço não existe neste site. O conteúdo todo está na página principal.</p>
        <a className="btn btn--primary" href="/vou/">
          Ir para o início
        </a>
      </main>
    </>
  )
}
