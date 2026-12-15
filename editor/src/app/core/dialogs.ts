import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { Format } from './doc-store';

export interface ConfirmData {
  title: string;
  message: string;
  ok?: string;
  cancel?: string;
}

@Component({
  selector: 'vou-confirm-dialog',
  imports: [MatDialogModule],
  template: `
    <h2 mat-dialog-title data-testid="dialog-title">{{ data.title }}</h2>
    <mat-dialog-content>
      <p style="white-space: pre-line">{{ data.message }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button class="btn" [mat-dialog-close]="false" data-testid="dialog-cancel">{{ data.cancel ?? 'Cancelar' }}</button>
      <button class="btn primary" [mat-dialog-close]="true" data-testid="dialog-ok" cdkFocusInitial>{{ data.ok ?? 'OK' }}</button>
    </mat-dialog-actions>
  `,
})
export class ConfirmDialog {
  readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
}

export interface NewPolicyResult {
  format: Format;
  product: string;
  version: string;
}

@Component({
  selector: 'vou-new-policy-dialog',
  imports: [MatDialogModule],
  template: `
    <h2 mat-dialog-title>Nova política</h2>
    <mat-dialog-content>
      <div class="form">
        <label>Formato
          <select [value]="format()" (change)="format.set($any($event.target).value)" data-testid="new-format">
            <option value="yaml">YAML</option>
            <option value="json">JSON</option>
          </select>
        </label>
        <label>product
          <input type="text" [value]="product()" (input)="product.set($any($event.target).value)" data-testid="new-product" placeholder="credito-pessoal" />
        </label>
        <label>version
          <input type="text" [value]="version()" (input)="version.set($any($event.target).value)" data-testid="new-version" placeholder="1.0.0" />
        </label>
        @if (!valid()) {
          <span class="hint">product: minúsculas, números, ".", "-" ou "_"; version: letras, números, ".", "-" ou "_".</span>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button class="btn" mat-dialog-close>Cancelar</button>
      <button class="btn primary" [disabled]="!valid()" (click)="ok()" data-testid="new-ok">Criar</button>
    </mat-dialog-actions>
  `,
  styles: `
    .form { display: flex; flex-direction: column; gap: 10px; min-width: 320px; }
    label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--vou-muted); }
  `,
})
export class NewPolicyDialog {
  private readonly ref = inject(MatDialogRef<NewPolicyDialog, NewPolicyResult>);
  readonly format = signal<Format>('yaml');
  readonly product = signal('');
  readonly version = signal('1.0.0');
  valid() {
    return /^[a-z0-9][a-z0-9._-]*$/.test(this.product()) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(this.version());
  }
  ok() {
    this.ref.close({ format: this.format(), product: this.product(), version: this.version() });
  }
}

export interface PromptData {
  title: string;
  label: string;
  value?: string;
  validate?: (v: string) => string | null;
  ok?: string;
}

@Component({
  selector: 'vou-prompt-dialog',
  imports: [MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <label class="f">{{ data.label }}
        <input type="text" [value]="value()" (input)="value.set($any($event.target).value)" data-testid="prompt-input" (keydown.enter)="ok()" autofocus />
      </label>
      @if (error()) {
        <div class="err" data-testid="prompt-error">{{ error() }}</div>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button class="btn" mat-dialog-close>Cancelar</button>
      <button class="btn primary" [disabled]="!!error()" (click)="ok()" data-testid="prompt-ok">{{ data.ok ?? 'OK' }}</button>
    </mat-dialog-actions>
  `,
  styles: `.f { display: flex; flex-direction: column; gap: 3px; min-width: 320px; font-size: 12px; color: var(--vou-muted); }`,
})
export class PromptDialog {
  readonly data = inject<PromptData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PromptDialog, string>);
  readonly value = signal(this.data.value ?? '');
  error() {
    return this.data.validate ? this.data.validate(this.value()) : null;
  }
  ok() {
    if (!this.error()) this.ref.close(this.value());
  }
}

/** Abre os diálogos e devolve Promises. */
export class Dialogs {
  constructor(private readonly dialog: MatDialog) {}
  async confirm(data: ConfirmData): Promise<boolean> {
    const ref = this.dialog.open(ConfirmDialog, { data, disableClose: false });
    return (await ref.afterClosed().toPromise()) === true;
  }
  async newPolicy(): Promise<NewPolicyResult | undefined> {
    return this.dialog.open(NewPolicyDialog).afterClosed().toPromise();
  }
  async prompt(data: PromptData): Promise<string | undefined> {
    return this.dialog.open(PromptDialog, { data }).afterClosed().toPromise();
  }
}
