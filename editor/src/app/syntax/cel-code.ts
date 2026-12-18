import { Component, ElementRef, OnDestroy, afterNextRender, input, viewChild } from '@angular/core';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { celHighlight, celLanguage } from '../shared/cel/cel-language';

/** Trecho CEL somente leitura, com o mesmo destaque do editor de expressões. */
@Component({
  selector: 'vou-cel-code',
  template: `<div #host class="host"></div>`,
  styles: `
    :host { display: block; min-width: 0; }
    :host ::ng-deep .cm-editor { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; background: transparent; }
    :host ::ng-deep .cm-content { padding: 2px 0; caret-color: transparent; }
    :host ::ng-deep .cm-scroller { overflow-x: auto; line-height: 1.4; }
  `,
})
export class CelCode implements OnDestroy {
  readonly code = input.required<string>();
  private readonly hostRef = viewChild.required<ElementRef<HTMLElement>>('host');
  private view?: EditorView;

  constructor() {
    afterNextRender(() => {
      this.view = new EditorView({
        parent: this.hostRef().nativeElement,
        state: EditorState.create({
          doc: this.code(),
          extensions: [
            celLanguage,
            celHighlight,
            EditorState.readOnly.of(true),
            EditorView.editable.of(false),
            EditorView.lineWrapping,
          ],
        }),
      });
    });
  }

  ngOnDestroy() {
    this.view?.destroy();
  }
}
