import type { DType, Prefix, Table } from './address'

export type Sev = 'error' | 'warning' | 'info'
export interface Issue { sev: Sev; rule: string; msg: string }

export type PointStatus = 'draft' | 'reviewed' | 'field_verified'
export type Confidence = 'vendor_doc' | 'confirm_offset' | 'inferred' | 'site_sheet' | 'ai_extracted'

export interface LibPoint {
  id: string; name: string; section: string | null
  table: Table; offset: number; dtype: DType; bit: number | null
  transport: 'rtu' | 'tcp'; fixed_unit: number | null
  access: 'R' | 'RW' | 'W'; mult: string; units: string; notes: string; logic: string
  confidence: Confidence; status: PointStatus; issues: Issue[]; blocked: boolean; evidence: string[]
  supplied?: string
}

export type WordOrder = 'high_first' | 'low_first' | 'n/a' | 'unknown'
export interface LibDevice {
  id: string; register_id: string; name: string; title: string; category: string; manufacturer: string
  protocol: string; source: string; status: PointStatus; legacy_site_sheet: boolean; sheet_status: string
  word_order: { value: WordOrder; confidence: 'high' | 'medium' | 'low'; evidence: string }
  setup: string[]; sources: string[]; points: LibPoint[]; default_tcp_unit?: number
  /** Manufacturer documents: register maps and datasheets, the maker's website, then a search link. */
  docs?: { label: string; url: string; kind: 'document' | 'website' | 'search' }[]
  // user-added devices
  custom?: boolean; created_by?: string; created_at?: string; review_state?: 'pending' | 'approved'
}

export interface Port { id: string; name: string; kind: 'rtu' | 'tcp'; prefix: Prefix; word_order_setting: 'high_first' | 'low_first' | 'unset'; baud?: string; parity?: string }
export interface Controller { id: string; name: string; model: string; ports: Port[] }
export interface PointChoice { point_id: string; direction?: 'in' | 'out'; display?: string; ref?: string }
export interface Verification { observed: string; result: 'ok' | 'wrong'; at: string; note?: string }
export interface Instance {
  id: string; device_id: string; controller_id: string; port_id: string
  tag: string; n: number; type: string; unit: number | null; ip: string | null
  points: PointChoice[]; offset_shift: number; verified: Record<string, Verification>
  entered: Record<string, boolean>
  findings: string[]
}
export interface Job {
  id: string; name: string; site: string; location: string[]
  controllers: Controller[]; instances: Instance[]
  created_at: string; updated_at: string; stage: 'setup' | 'entry' | 'commissioning' | 'closed'
  override_reason?: string
}

export interface GeneratedPoint {
  point_id: string | null; microblock: string; display: string; ref: string; address: string
  units: string; logic: string; status: PointStatus | 'spare'; issues: Issue[]
  dtype?: DType; notes?: string
}
export interface Probe { point_id: string; kind: string; expected: [number, number] | null; units: string }
export interface Program {
  instance_id: string; ref: string; display: string; location: string; device: string; device_id: string
  points: GeneratedPoint[]; issues: Issue[]; probes: Probe[]; controller: string; port: string
}
