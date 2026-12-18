import { Component, HostListener, computed, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { AppState, Section } from './core/app-state';
import { FlowOps } from './core/flow-ops';
import { Badge } from './shared/ui/badge';
import { Button } from './shared/ui/button';
import { Icon } from './shared/ui/icon';
import { SyntaxView } from './syntax/syntax-view';
import { ContractsView } from './views/contracts-view';
import { NodeView } from './views/node-view';
import { PipelineView } from './views/pipeline-view';
import { Simulator } from './views/simulator';
import { SourceView } from './views/source-view';
import { TestsView } from './views/tests-view';
import { ValidationPanel } from './views/validation-panel';

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);

@Component({
  selector: 'app-root',
  imports: [MatMenuModule, Icon, Badge, Button, ContractsView, NodeView, PipelineView, TestsView, SourceView, SyntaxView, ValidationPanel, Simulator],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly state = inject(AppState);
  readonly ops = inject(FlowOps);
  readonly mod = IS_MAC ? '⌘' : 'Ctrl+';
  readonly sections: { key: Section; label: string; icon: string }[] = [
    { key: 'contracts', label: 'Contrato', icon: 'data_object' },
    { key: 'flow', label: 'Flow', icon: 'account_tree' },
    { key: 'tests', label: 'Testes', icon: 'fact_check' },
    { key: 'source', label: 'Código', icon: 'code' },
  ];

  readonly sectionLabel = computed(() => (this.state.section() === 'syntax' ? 'Ajuda de sintaxe' : this.sections.find((s) => s.key === this.state.section())?.label ?? ''));
  /** O inspector de simulação aparece em todas as seções com política, menos na ajuda. */
  readonly showInspector = computed(() => this.state.inspectorOpen() && this.state.section() !== 'syntax');

  readonly problems = computed(() => {
    const e = this.state.errorCount();
    const w = this.state.warningCount();
    if (e === 0 && w === 0) return { tone: 'success' as const, icon: 'check_circle', text: 'Sem problemas' };
    const parts = [];
    if (e) parts.push(`${e} ${e === 1 ? 'erro' : 'erros'}`);
    if (w) parts.push(`${w} ${w === 1 ? 'aviso' : 'avisos'}`);
    return { tone: e ? ('danger' as const) : ('warning' as const), icon: e ? 'error' : 'warning', text: parts.join(' · ') };
  });

  readonly tests = computed(() => {
    const s = this.state.testsStatus();
    switch (s.kind) {
      case 'none':
        return null;
      case 'blocked':
        return { tone: 'neutral' as const, icon: 'block', text: 'testes bloqueados', title: 'Os testes voltam a rodar quando a política não tiver erros' };
      case 'running':
        return { tone: 'neutral' as const, icon: 'progress_activity', text: 'rodando testes…', title: '' };
      case 'done':
        return {
          tone: s.passed === s.total ? ('success' as const) : ('danger' as const),
          icon: s.passed === s.total ? 'check_circle' : 'cancel',
          text: `${s.passed}/${s.total} testes`,
          title: s.passed === s.total ? 'Todos os casos passam' : 'Abrir o primeiro caso reprovado',
        };
    }
  });

  /** Expõe o estado para os testes e2e. */
  constructor() {
    (window as unknown as Record<string, unknown>)['__vou'] = this.state;
  }

  /** Atalhos globais: ⌘S salvar, ⌘O abrir, ⌘N nova, ⌘J problemas. */
  @HostListener('document:keydown', ['$event'])
  onKey(ev: KeyboardEvent) {
    if (!(ev.metaKey || ev.ctrlKey) || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 's') {
      ev.preventDefault();
      if (ev.shiftKey) void this.state.saveTests();
      else void this.state.savePolicy();
    } else if (k === 'o' && !ev.shiftKey) {
      ev.preventDefault();
      void this.state.openPolicy();
    } else if (k === 'n' && !ev.shiftKey) {
      ev.preventDefault();
      void this.state.newPolicy();
    } else if (k === 'j' && !ev.shiftKey && this.state.policy.loaded()) {
      ev.preventDefault();
      this.state.problemsOpen.update((v) => !v);
    }
  }

  go(s: Section) {
    this.state.section.set(s);
  }
}
