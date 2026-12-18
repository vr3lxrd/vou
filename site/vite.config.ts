import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// No dev, o index.html recebe o mesmo HTML que o build pré-renderiza
// (src/entry-server.tsx), para o dev e o site publicado serem iguais.
function devPrerender(): Plugin {
  return {
    name: 'vou-dev-prerender',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        const server = ctx.server
        if (!server) return html
        const { render } = await server.ssrLoadModule('/src/entry-server.tsx')
        const out = render()
        const page = ctx.path === '/404.html' ? out.notFound : out.home
        return html.replace('<!--head-->', page.head).replace('<!--app-->', page.html)
      },
    },
  }
}

// O site é servido em https://vr3lxrd.github.io/vou/ (GitHub Pages do repositório).
export default defineConfig({
  base: '/vou/',
  plugins: [react(), devPrerender()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: 4300 },
  preview: { port: 4310 },
})
