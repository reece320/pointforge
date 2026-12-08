// Shared configuration: the same YAML files the Python engine reads (config/*.yaml).
import yaml from 'js-yaml'
import alcRaw from '../../../config/alc_datatypes.yaml?raw'
import namingRaw from '../../../config/naming.yaml?raw'
import sparesRaw from '../../../config/spares.yaml?raw'
import vsdRaw from '../../../config/templates/vsd.yaml?raw'

export interface TableCfg { first?: number; last?: number; prefix?: number; five_digit_max?: number; six_digit_max?: number; writable: boolean }
export interface AlcConfig {
  prefixes: Record<string, { transport: 'rtu' | 'tcp'; note: string }>
  keywords: Record<string, { canonical: string; dtype: string; regs: number; tables: string[] }>
  tables: Record<string, TableCfg>
  unit_id: { rtu: [number, number]; tcp: [number, number] }
  limits: { points_per_controller: number; tcp_connections: number; ref_name_max: number }
  word_order: { setting_name: string }
}
export interface NamingCfg {
  program_ref: string; program_display: string
  point_ref_suffix: { in: string; out: string }; point_display_suffix: { in: string; out: string }
  ref_max: number; abbreviations: Record<string, string>
}
export interface SpareCfg { microblock: string; count: number; display: string; ref: string }
export interface TemplateRole { role: string; display: string; dir: 'in' | 'out'; match: string[] }
export interface TemplateCfg { id: string; name: string; type: string; categories: string[]; roles: TemplateRole[] }

export const ALC = yaml.load(alcRaw) as AlcConfig
export const NAMING = yaml.load(namingRaw) as NamingCfg
export const SPARES = yaml.load(sparesRaw) as SpareCfg[]
export const TEMPLATES: TemplateCfg[] = [yaml.load(vsdRaw) as TemplateCfg]
