/** Modelo e filtro do dicionário de sintaxe (`cel-syntax.json`). */

export type SyntaxStatus = 'aceito' | 'rejeitado';

export interface SyntaxExample {
  cel: string;
  esperado: 'aceita' | 'rejeita';
  /** Trecho da mensagem do compilador, quando rejeita. */
  erro?: string;
  /** Valor avaliado (apenas exemplos sem nomes). */
  resultado?: string;
  /** Escala do output usada para o resultado. */
  escala?: number;
  /** Modo de arredondamento da política usado no exemplo (padrão half_up). */
  arredondamento?: string;
}

export interface SyntaxEntry {
  id: string;
  categoria: string;
  titulo: string;
  sintaxe: string;
  descricao: string;
  status: SyntaxStatus;
  observacao?: string;
  /** Nomes de funções/macros do cel-go cobertos por esta entrada. */
  cobre: string[];
  exemplos: SyntaxExample[];
}

export interface SyntaxCategory {
  id: string;
  titulo: string;
}

export interface SyntaxDict {
  versao_celgo: string;
  escopo: Record<string, string>;
  categorias: SyntaxCategory[];
  entradas: SyntaxEntry[];
}

export interface SyntaxFilter {
  query: string;
  /** '' = todas. */
  categoria: string;
  /** '' = todos. */
  status: '' | SyntaxStatus;
}

export const STATUS_LABEL: Record<SyntaxStatus, string> = {
  aceito: 'aceito pelo vou',
  rejeitado: 'rejeitado pelo vou',
};

/** Minúsculas e sem acentos, para comparar texto livre. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Aplica busca, categoria e status. A busca ignora maiúsculas e acentos e olha
 * título, sintaxe e descrição; com busca, as entradas cujo título casa vêm
 * primeiro, sem mudar a ordem relativa do dicionário.
 */
export function filterEntries(entries: SyntaxEntry[], f: SyntaxFilter): SyntaxEntry[] {
  const q = normalize(f.query.trim());
  const out = entries.filter(
    (e) =>
      (!f.categoria || e.categoria === f.categoria) &&
      (!f.status || e.status === f.status) &&
      (!q || normalize(`${e.titulo}\n${e.sintaxe}\n${e.descricao}`).includes(q)),
  );
  if (!q) return out;
  const inTitle = (e: SyntaxEntry) => normalize(e.titulo).includes(q);
  return [...out.filter(inTitle), ...out.filter((e) => !inTitle(e))];
}

/** Divide um texto com `código` em segmentos para exibição sem innerHTML. */
export function inlineCode(text: string): { code: boolean; text: string }[] {
  return text
    .split('`')
    .map((t, i) => ({ code: i % 2 === 1, text: t }))
    .filter((s) => s.text !== '');
}
