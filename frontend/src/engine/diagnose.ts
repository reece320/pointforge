// "Value looks wrong?" diagnosis helper (port of backend/pointforge/domain/diagnose.py)

export interface Hypothesis {
  cause: string; score: number; explanation: string; fix: string; device_wide: boolean
  action?: { type: 'word_order' | 'offset' | 'verify'; candidates?: number[] }
}

export const swapU32 = (v: number) => { v = v >>> 0; return (((v & 0xffff) << 16) >>> 0) + (v >>> 16) }

export function swapFloat(f: number): number {
  const b = new DataView(new ArrayBuffer(4))
  b.setFloat32(0, f)
  const bits = swapU32(b.getUint32(0))
  b.setUint32(0, bits)
  return b.getFloat32(0)
}

const close = (a: number, b: number, tol = 0.15) => b === 0 ? Math.abs(a) < 1e-6 : Math.abs(a - b) / Math.abs(b) <= tol
const H = (cause: string, score: number, explanation: string, fix: string, device_wide = false, action?: Hypothesis['action']): Hypothesis =>
  ({ cause, score, explanation, fix, device_wide, action })
const fmt = (n: number) => Number.isInteger(n) ? String(n) : String(+n.toPrecision(6))

export function diagnose(observed: number | null, expected: number | null, dtype: string,
  opts: { errorText?: string; neighbours?: Record<string, number>; mult?: number | null } = {}): Hypothesis[] {
  const hs: Hypothesis[] = []
  const et = (opts.errorText ?? '').toLowerCase()
  const mult = opts.mult || null
  if (et) {
    if (['illegal data address', 'exception 2', 'invalid address', 'no such'].some(k => et.includes(k)))
      hs.push(H('Wrong register / table', 0.9, "The device rejected the register: it doesn't exist in that table.",
        'Check 3xxxx (input) vs 4xxxx (holding), and whether the document numbers from 0 or 1.'))
    if (['timeout', 'no response', 'communication', 'comm fail'].some(k => et.includes(k)))
      hs.push(H('No communication', 0.9, 'No reply from the device.',
        'Check unit ID, baud/parity, wiring polarity, termination, and (TCP) IP and unit 255.', true))
  }
  if (observed === null || Number.isNaN(observed)) {
    hs.push(H('Not available', 0.6, "The device returns 'not available' (NaN).", 'The value may not be supported by this model or option: check the device.'))
    return hs.sort((a, b) => b.score - a.score)
  }
  if ((dtype === 'uint16' || dtype === 'int16') && [65535, -1, 32767, -32768, 32768].includes(observed))
    hs.push(H('Not available marker', 0.7, `${fmt(observed)} is a common 'not available' value.`, 'The device has no valid value for this point: check the option/sensor is fitted.'))
  if ((dtype === 'uint32' || dtype === 'int32') && [0xffffffff, 0x7fffffff, 0x80000000].includes(observed))
    hs.push(H('Not available marker', 0.7, `${fmt(observed)} is a common 'not available' value.`, 'The device has no valid value for this point.'))

  if (expected !== null) {
    const rawExp = mult ? expected / mult : expected
    if ((dtype === 'uint32' || dtype === 'int32') && Number.isInteger(observed)) {
      let sw = swapU32(observed)
      if (dtype === 'int32' && sw >= 2 ** 31) sw -= 2 ** 32
      if (close(sw, rawExp, 0.05) && !close(observed, rawExp, 0.05))
        hs.push(H('32-bit word order swapped', 0.95, `Swapping the two words of ${fmt(observed)} gives ${fmt(sw)}, which matches.`,
          "Change the driver's 'Reverse FLOAT/32 bit Integer' setting for this port, or move the device to a port with the other word order.", true, { type: 'word_order' }))
    }
    if (dtype === 'float32') {
      const sw = swapFloat(observed)
      if (Number.isFinite(sw) && close(sw, rawExp, 0.05) && !close(observed, rawExp, 0.05))
        hs.push(H('32-bit word order swapped', 0.95, `Reading ${fmt(observed)} with the words swapped gives ${fmt(sw)}, which matches.`,
          "Change the driver's 'Reverse FLOAT/32 bit Integer' setting for this port.", true, { type: 'word_order' }))
      else if (Math.abs(observed) > 1e15 || (observed !== 0 && Math.abs(observed) < 1e-15))
        hs.push(H('Off by one register (float)', 0.75, 'A float read one register out of step gives huge or tiny garbage values.',
          'Shift every register of this device by 1 and re-check.', true, { type: 'offset', candidates: [-1, 1] }))
    }
    if (rawExp && observed && !close(observed, rawExp, 0.05)) {
      const ratio = observed / rawExp
      for (let n = -4; n <= 4; n++) {
        if (n && close(ratio, 10 ** n, 0.05)) {
          hs.push(H('Scaling', 0.85, `The value is ${fmt(10 ** n)} x what was expected.`, `Apply a factor of ${fmt(10 ** -n)} in logic (check the scaling column).`))
          break
        }
      }
    }
    for (const [name, val] of Object.entries(opts.neighbours ?? {})) {
      if (close(observed, mult ? val / mult : val, 0.03)) {
        hs.push(H('Off by one register / wrong point', 0.8, `The value matches '${name}', not this point.`,
          "The document's numbering base may be wrong: shift the device by one register and check again, or fix this point's register.",
          true, { type: 'offset', candidates: [-1, 1] }))
        break
      }
    }
    if (close(observed, rawExp, 0.05)) hs.push(H('Value is correct', 0.99, 'The reading matches the expected value.', 'Mark the point verified.', false, { type: 'verify' }))
  }
  if (!hs.length) hs.push(H('Unclear', 0.2, 'No single cause explains the reading.',
    'Check the point against the device display, try the probe points, and compare Uint at N and N+1 to see which register holds the value.'))
  return hs.sort((a, b) => b.score - a.score)
}
