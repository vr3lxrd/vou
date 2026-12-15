export interface Diagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  path: string;
  nodeId?: string;
  line?: number;
  column?: number;
  file?: 'policy' | 'tests';
}

export type FieldType = 'bool' | 'int' | 'decimal' | 'string' | 'enum';
export const FIELD_TYPES: FieldType[] = ['bool', 'int', 'decimal', 'string', 'enum'];
export const ROUNDING_MODES = ['half_up', 'half_even', 'down'];
export type Ns = 'input' | 'var' | 'output';

export interface ContractField {
  ns: Ns;
  name: string;
  type: FieldType;
  values?: string[];
  required?: boolean;
  default?: string;
}

export interface TraceEntry {
  id: string;
  type: string;
  outcome: string;
  row?: number;
  assignments?: Record<string, unknown>;
  before?: string;
  after?: string;
}

export interface ErrorBody {
  code: string;
  node?: string;
  message?: string;
  unresolved?: string[];
  violations?: { field: string; message: string }[];
}

export interface DecideResult {
  executed: boolean;
  diagnostics: Diagnostic[];
  status?: number;
  output?: Record<string, unknown>;
  trace?: TraceEntry[];
  error?: ErrorBody;
  policy?: { product: string; version: string; digest: string };
}

export interface CaseResult {
  name: string;
  passed: boolean;
  expected: { output?: Record<string, unknown>; error?: string };
  got: { output?: Record<string, unknown>; error?: ErrorBody };
  status: number;
  trace?: TraceEntry[];
}

export interface TestsResult {
  executed: boolean;
  diagnostics: Diagnostic[];
  cases: CaseResult[];
  passed: number;
  failed: number;
}
