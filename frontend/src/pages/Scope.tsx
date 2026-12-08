import { marked } from 'marked'
import { useMemo, useState } from 'react'
import scope from '../../../docs/PROJECT_SCOPE.md?raw'
import alc from '../../../docs/ALC_MODBUS_ADDRESSING.md?raw'
import hli from '../../../docs/HLI_MODBUS_SHEET_REVIEW.md?raw'
import reg from '../../../docs/MODBUS_REGISTER_VALIDATION.md?raw'
import status from '../../../docs/BUILD_STATUS.md?raw'

const DOCS: [string, string, string][] = [['status', 'Build status', status], ['scope', 'Project scope', scope], ['alc', 'ALC addressing spec', alc], ['hli', 'Company sheet review', hli], ['register', 'Register validation', reg]]

export default function Scope() {
  const [k, setK] = useState('status')
  const doc = DOCS.find(d => d[0] === k)!
  // Our own documents; links open outside the page.
  const html = useMemo(() => (marked.parse(doc[2], { async: false }) as string).replace(/<a href="(https?:[^"]+)"/g, '<a target="_blank" rel="noopener" href="$1"'), [doc])
  return <>
    <nav className="steps" aria-label="Documents">{DOCS.map(([id, l]) => <button key={id} aria-current={k === id ? 'step' : undefined} onClick={() => setK(id)}>{l}</button>)}</nav>
    <article className="panel md" dangerouslySetInnerHTML={{ __html: html }} />
  </>
}
