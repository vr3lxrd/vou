import { Component, inject } from '@angular/core';
import { AppState } from '../core/app-state';

@Component({
  selector: 'vou-source-view',
  template: `
    <div class="row head">
      <strong>Código-fonte ({{ state.policy.format().toUpperCase() }})</strong>
      <span class="hint">somente leitura — é exatamente o que será validado e salvo</span>
    </div>
    <pre class="src mono" tabindex="0" aria-label="Código-fonte da política" data-testid="source-text">{{ state.policy.text() }}</pre>
  `,
  styles: `.head { margin-bottom: 6px; gap: 12px; } .src { background: #fff; border: 1px solid var(--vou-border); border-radius: 6px; padding: 10px 12px; margin: 0; overflow: auto; font-size: 12.5px; line-height: 1.45; }`,
})
export class SourceView {
  readonly state = inject(AppState);
}
