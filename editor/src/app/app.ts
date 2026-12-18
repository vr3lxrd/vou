import { Component, inject } from '@angular/core';
import { AppState, Section } from './core/app-state';
import { ContractsView } from './views/contracts-view';
import { FlowView } from './views/flow-view';
import { MetaView } from './views/meta-view';
import { Simulator } from './views/simulator';
import { SourceView } from './views/source-view';
import { SyntaxView } from './syntax/syntax-view';
import { TestsView } from './views/tests-view';
import { ValidationPanel } from './views/validation-panel';

@Component({
  selector: 'app-root',
  imports: [MetaView, ContractsView, FlowView, TestsView, SourceView, SyntaxView, ValidationPanel, Simulator],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly state = inject(AppState);
  readonly sections: { key: Section; label: string }[] = [
    { key: 'meta', label: 'Metadados' },
    { key: 'contracts', label: 'Contratos' },
    { key: 'flow', label: 'Flow' },
    { key: 'tests', label: 'Testes' },
    { key: 'source', label: 'Código-fonte' },
    { key: 'syntax', label: 'Syntax helper' },
  ];

  /** Expõe o estado para os testes e2e. */
  constructor() {
    (window as unknown as Record<string, unknown>)['__vou'] = this.state;
  }
}
