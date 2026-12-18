// Links para arquivos do repositório. Cada caminho usado no site é registrado
// durante a pré-renderização, e scripts/check-links.mjs confere que existe.
export const REPO_URL = 'https://github.com/vr3lxrd/vou'
export const EDITOR_URL = '/vou/editor/'

const used = new Set<string>()

/** URL de um arquivo ou pasta do repositório na main (ancora opcional após #). */
export function repo(path: string): string {
  const [file, anchor] = path.split('#')
  used.add(file.replace(/\/$/, ''))
  const kind = file.endsWith('/') ? 'tree' : 'blob'
  return `${REPO_URL}/${kind}/main/${file.replace(/\/$/, '')}${anchor ? `#${anchor}` : ''}`
}

export function usedRepoPaths(): string[] {
  return [...used].sort()
}
