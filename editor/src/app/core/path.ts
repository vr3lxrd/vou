import { Path } from './doc-store';

/** Lê um caminho de diagnóstico: `flow[2].rules[4][1]`, `flow[0].then["output.taxa"]`. */
export function parsePath(s: string): Path {
  const out: Path = [];
  const re = /\[(\d+)\]|\["((?:[^"\\]|\\.)*)"\]|([^.[\]]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m[1] !== undefined) out.push(Number(m[1]));
    else if (m[2] !== undefined) out.push(JSON.parse('"' + m[2] + '"'));
    else out.push(m[3]);
  }
  return out;
}

/** Inverso de parsePath. */
export function formatPath(p: Path): string {
  let s = '';
  for (const seg of p) {
    if (typeof seg === 'number') s += `[${seg}]`;
    else if (/[.\-/ ]/.test(seg)) s += `[${JSON.stringify(seg)}]`;
    else s += s ? '.' + seg : seg;
  }
  return s;
}

export function pathKey(p: Path): string {
  return formatPath(p);
}
