import { Injectable } from '@angular/core';
import { Format } from './doc-store';

export interface OpenedFile {
  name: string;
  text: string;
  format: Format;
  handle?: FileSystemFileHandleLike;
}

/** Subconjunto da File System Access API usado aqui. */
export interface FileSystemFileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

export class FileFormatError extends Error {}

/** Deduz o formato pela extensão; extensões inválidas são recusadas. */
export function formatFromName(name: string): Format {
  const m = /\.([^.]+)$/.exec(name.toLowerCase());
  const ext = m?.[1];
  if (ext === 'yaml' || ext === 'yml') return 'yaml';
  if (ext === 'json') return 'json';
  throw new FileFormatError(`Extensão não suportada em "${name}": use .yaml, .yml ou .json.`);
}

const PICKER_TYPES = [
  { description: 'Políticas e testes (YAML/JSON)', accept: { 'application/x-yaml': ['.yaml', '.yml'], 'application/json': ['.json'] } },
];

/**
 * Acesso a arquivos: File System Access API (Chromium), gravando no mesmo
 * arquivo; nos demais navegadores, upload para abrir e download para salvar.
 */
@Injectable({ providedIn: 'root' })
export class FileService {
  get supportsFsAccess(): boolean {
    return typeof (window as unknown as Record<string, unknown>)['showOpenFilePicker'] === 'function';
  }

  async open(): Promise<OpenedFile | null> {
    if (this.supportsFsAccess) {
      try {
        const [handle] = await (window as any).showOpenFilePicker({ types: PICKER_TYPES, multiple: false }); // eslint-disable-line @typescript-eslint/no-explicit-any
        const file = await handle.getFile();
        const format = formatFromName(file.name);
        return { name: file.name, text: await file.text(), format, handle };
      } catch (e) {
        if ((e as DOMException).name === 'AbortError') return null;
        throw e;
      }
    }
    return this.openViaInput();
  }

  private openViaInput(): Promise<OpenedFile | null> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.yaml,.yml,.json';
      input.setAttribute('data-testid', 'file-input');
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        try {
          const format = formatFromName(file.name);
          resolve({ name: file.name, text: await file.text(), format });
        } catch (e) {
          reject(e);
        }
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }

  /** Salva no mesmo arquivo (FS Access) ou faz download. Devolve o handle usado. */
  async save(name: string, text: string, handle?: FileSystemFileHandleLike): Promise<FileSystemFileHandleLike | undefined> {
    if (this.supportsFsAccess) {
      try {
        const h: FileSystemFileHandleLike =
          handle ?? (await (window as any).showSaveFilePicker({ suggestedName: name, types: PICKER_TYPES })); // eslint-disable-line @typescript-eslint/no-explicit-any
        const w = await h.createWritable();
        await w.write(text);
        await w.close();
        return h;
      } catch (e) {
        if ((e as DOMException).name === 'AbortError') return undefined;
        throw e;
      }
    }
    this.download(name, text);
    return undefined;
  }

  download(name: string, text: string) {
    const blob = new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'application/x-yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
