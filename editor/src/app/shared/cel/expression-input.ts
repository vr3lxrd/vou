import { Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, output, viewChild } from '@angular/core';
import { autocompletion, completionStatus } from '@codemirror/autocomplete';
import { Diagnostic as CmDiagnostic, linter, setDiagnostics } from '@codemirror/lint';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
import { AppState } from '../../core/app-state';
import { Diagnostic } from '../../core/models';
import { celCompletions, celHighlight, celLanguage, targetCompletions } from './cel-language';

/**
 * Editor de expressão de uma linha (CodeMirror 6) com destaque de sintaxe
 * CEL, autocomplete pelo contrato e diagnósticos do `check`.
 */
@Component({
  selector: 'vou-expr',
  template: `<div #host class="host" [attr.data-testid]="testId()"></div>`,
  styles: `
    :host { display: block; min-width: 0; }
    .host { border: 1px solid var(--vou-line); border-radius: 6px; background: var(--vou-surface); }
    .host.focused { border-color: var(--vou-accent); box-shadow: 0 0 0 3px var(--vou-accent-soft); }
    :host(.has-error) .host { border-color: var(--vou-error); background: var(--vou-error-bg); }
    :host(.has-warning) .host { border-color: var(--vou-warn); background: var(--vou-warn-bg); }
    :host(.bare) .host { border: 0; background: transparent; }
    :host ::ng-deep .cm-editor { font-family: var(--vou-mono); font-size: 13px; }
    :host ::ng-deep .cm-content { padding: 3px 4px; }
    :host ::ng-deep .cm-scroller { overflow: hidden; line-height: 1.4; }
  `,
  host: { '[class.has-error]': 'hasError()', '[class.has-warning]': 'hasWarning()' },
})
export class ExpressionInput implements OnDestroy {
  private readonly state = inject(AppState);
  private readonly hostRef = viewChild.required<ElementRef<HTMLElement>>('host');

  readonly value = input('');
  readonly placeholder = input('');
  readonly testId = input('expr');
  readonly diagnostics = input<Diagnostic[]>([]);
  readonly autofocus = input(false);
  /** 'cell' = células de condição de tabela (sem autocomplete de nomes); 'target' = alvo var./output. */
  readonly mode = input<'expr' | 'cell' | 'target'>('expr');

  readonly valueChange = output<string>();
  readonly enter = output<void>();
  readonly tab = output<boolean>(); // true = shift
  readonly escape = output<void>();
  readonly blurred = output<void>();

  private view?: EditorView;
  private applying = false;

  hasError() {
    return this.diagnostics().some((d) => d.severity === 'error');
  }
  hasWarning() {
    return !this.hasError() && this.diagnostics().some((d) => d.severity === 'warning');
  }

  constructor() {
    afterNextRender(() => this.create());
    effect(() => {
      const v = this.value();
      if (this.view && this.view.state.doc.toString() !== v) {
        this.applying = true;
        this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: v } });
        this.applying = false;
      }
    });
    effect(() => {
      const ds = this.diagnostics();
      if (!this.view) return;
      const len = this.view.state.doc.length;
      const cm: CmDiagnostic[] = ds.map((d) => ({
        from: 0,
        to: len,
        severity: d.severity,
        message: d.message,
      }));
      this.view.dispatch(setDiagnostics(this.view.state, cm));
    });
  }

  private create() {
    const contract = () => this.state.contract();
    this.view = new EditorView({
      parent: this.hostRef().nativeElement,
      state: EditorState.create({
        doc: this.value(),
        extensions: [
          // antes do autocomplete: Enter/Tab/Esc são do editor, exceto com sugestões abertas
          Prec.highest(
            keymap.of([
              { key: 'Enter', run: (v) => (completionStatus(v.state) === 'active' ? false : (this.enter.emit(), true)) },
              {
                key: 'Tab',
                run: (v) => (completionStatus(v.state) === 'active' ? false : (this.tab.emit(false), true)),
                shift: () => (this.tab.emit(true), true),
              },
              { key: 'Escape', run: (v) => (completionStatus(v.state) === 'active' ? false : (this.escape.emit(), true)) },
            ]),
          ),
          celLanguage,
          celHighlight,
          ...(this.mode() === 'expr' ? [autocompletion({ override: [celCompletions(contract)], icons: false })] : []),
          ...(this.mode() === 'target' ? [autocompletion({ override: [targetCompletions(contract)], icons: false, activateOnTyping: true })] : []),
          linter(null),
          cmPlaceholder(this.placeholder()),
          EditorState.transactionFilter.of((tr) => (tr.newDoc.lines > 1 ? [] : tr)),
          EditorView.contentAttributes.of({ 'aria-label': this.testId() }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !this.applying) this.valueChange.emit(u.state.doc.toString());
            const el = this.hostRef().nativeElement;
            el.classList.toggle('focused', u.view.hasFocus);
          }),
          EditorView.domEventHandlers({ blur: () => (this.blurred.emit(), false) }),
        ],
      }),
    });
    if (this.autofocus()) {
      this.view.focus();
      this.view.dispatch({ selection: { anchor: this.view.state.doc.length } });
    }
  }

  focus() {
    this.view?.focus();
  }

  ngOnDestroy() {
    this.view?.destroy();
  }
}
