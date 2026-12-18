import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Ícone do editor: Material Symbols Outlined, servido localmente (pacote
 * `material-symbols`, sem CDN). Tamanho e peso definidos aqui, num só lugar.
 *
 * A ligadura vem de `::before { content: attr(data-icon) }`: o nome do ícone
 * não entra no texto do elemento (nem no de quem o contém, como um badge) e o
 * ícone é decorativo: o rótulo acessível fica no botão ou no texto ao lado.
 */
@Component({
  selector: 'vou-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[attr.data-icon]': 'name()' },
  template: ``,
  styles: `
    :host { display: inline-flex; flex: none; align-items: center; justify-content: center; width: var(--vou-icon-size, 18px); height: var(--vou-icon-size, 18px); line-height: 1; overflow: hidden; }
    :host::before {
      content: attr(data-icon);
      font-family: 'Material Symbols Outlined';
      font-weight: normal; font-style: normal; font-size: var(--vou-icon-size, 18px); line-height: 1; letter-spacing: normal; text-transform: none; white-space: nowrap; direction: ltr;
      font-feature-settings: 'liga'; -webkit-font-smoothing: antialiased;
      font-variation-settings: 'FILL' var(--vou-icon-fill, 0), 'wght' 400, 'GRAD' 0, 'opsz' 20;
    }
  `,
})
export class Icon {
  /** Nome da ligadura do Material Symbols (ex.: `content_copy`, `close`). */
  readonly name = input.required<string>();
}
