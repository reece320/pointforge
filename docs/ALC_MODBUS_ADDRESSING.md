# ALC Modbus Network Point Addressing: Specification & Verification Plan

**Companion to:** `PROJECT_SCOPE.md` §3.1
**Revision:** 4 (2026-12-07). Adds port-specific serial prefixes, IP-by-index and the TCP unit-ID rule from `MODBUS_REGISTER_VALIDATION.md`.

## Confidence levels
| Tag | Meaning |
|---|---|
| **CONFIRMED** | Proven by the user's live WebCTRL Network IO report (CHWP 1 VSD, 42 Example St, unit 4) |
| **DOCUMENTED** | Stated in Automated Logic / Carrier published Modbus material (cut sheet, integration guides), seen as search-indexed excerpts. The full PDFs couldn't be opened from this session. |
| **FORUM** | Working example from a field user |
| **OPEN** | Must be settled by the field tests in §7 |

---

## 1. Summary: what is settled and what is open

| # | Question | Answer | Confidence |
|---|---|---|---|
| 1 | Address template (serial) | `modbus://<Type>/<Register>/<UnitID>` | CONFIRMED |
| 2 | Keyword list | `Uint`, `Sint`, `Uint32`, `Sint32`, `Float`, `BITn`, `Do`, `Di`. **64-bit is not supported.** | DOCUMENTED |
| 3 | Keyword and prefix case | Case-insensitive (`DI`/`Di`, `UINT`/`Uint`, `MTCPIP://`) | CONFIRMED + company sheet |
| 4 | Register numbering | Modicon **1-based**: 40104 reads parameter 0104 (motor current) correctly | CONFIRMED |
| 5 | Register forms | 5-digit works (40104). 6-digit ranges are documented: `300001–365535`, `400001–465535` | CONFIRMED + DOCUMENTED |
| 6 | Registers > 9999 (e.g. ABB `420212`) | Inside the documented 6-digit range, so **addressable** | DOCUMENTED |
| 7 | Coils | `Do`, range **1–9999** (no `0` prefix, no zero-padding) | DOCUMENTED |
| 8 | Discrete inputs | `Di`, range **10001–19999** | CONFIRMED (10003–10010) + DOCUMENTED |
| 9 | `BITn` | n = **0–15**. BNI on input or holding registers, **BNO on holding registers (writable)**. Output `BIT0`–`BIT15` (no leading zero); `BIT00`–`BIT15` is accepted on import. For a high-word-first 32-bit status register, bits 0–15 are in register **N+1** | DOCUMENTED |
| 9a | Port-specific serial prefix | `modbus1://` / `modbus2://` select port S1 / S2; `modbus://` remains valid | DOCUMENTED (Carrier i-Vu XT guide, drv_fwex) |
| 9b | TCP IP by index | Last field may be an IP Index Table number instead of a dotted IP | DOCUMENTED (Carrier i-Vu XT guide) |
| 10 | 32-bit / Float register use | Two consecutive registers; **address the lower number** | DOCUMENTED |
| 11 | Register number format | **Decimal only** (no hex) | DOCUMENTED |
| 12 | Capacity | **800 Modbus points** per OptiFlex controller; up to **60 TCP connections** per controller | DOCUMENTED |
| 13 | Ref name rules | Lowercase, **max 40 chars**, cannot start with a digit, letters/digits/`_`/`-`, no spaces, unique in the program | DOCUMENTED (older EIKON docs) |
| 14 | Display name rules | Any characters except `"` | DOCUMENTED |
| **O1** | 32-bit **word order** | It is a **driver-wide setting**: "Reverse FLOAT/32 bit Integer" (LGR driver). All the high-word-first devices in the company sheet need **Yes**, so ALC's default is probably low word first. One word order per driver → rule V28 | **MOSTLY ANSWERED (company sheet) → T04 confirms** |
| **O5** | Name and scope (per port or per controller) of the word-order setting on OptiFlex/G5 drivers | LGR naming known only | **OPEN → check the driver page** |
| **O2** | `BITn`: is BIT0 the least significant bit? | The company sheet's Danfoss entries (BIT11 = Running, BIT7 = Warning) only work if BIT0 = LSB. `BIT06` (leading zero) also appears | **MOSTLY ANSWERED → T07 confirms** |
| **O3** | Modbus TCP: IP in the address string or in driver properties? | Company sheet (MOXA): `MTCPIP://TYPE/REG/UNIT/IP`, so the IP is in the address (LGR era) | **ANSWERED for LGR; confirm on OptiFlex** |
| **O4** | Write function code (FC06 vs FC16) for single registers | Not stated | **OPEN → T16, only matters for devices that reject one of them** |

---

## 2. Modbus RTU (serial) grammar

```
modbus://<Type>/<Register>/<UnitID>
```
- `<UnitID>`: 1–247.
- Prefix variants: `modbus://` (default port) or `modbus1://` / `modbus2://` (port S1 / S2 on drv_fwex controllers). The export profile chooses which one to use.
- Examples: `modbus://Uint/40104/4`, `modbus://Di/10004/4` (CONFIRMED); `modbus://UINT/40128/26` (DOCUMENTED).

## 3. Modbus TCP/IP grammar (O3)

Published material shows two ways to configure it:

| Form | Source | Notes |
|---|---|---|
| `mtcpip://<Type>/<Register>/<UnitID>/<IPAddress>` | ALC Modbus Integration Guide (2012); FORUM example `mtcpip://UNIT/40128/3/192.168.168.1` (`UNIT` is a typo of `UINT`) | IP is in each point's address |
| `modbus://<Type>/<Register>/<UnitID>`, with the **IP address set in the driver/protocol properties** | Carrier i-Vu Modbus TCP/IP guide ("enter the controller's IP address" in driver properties, Modbus TCP/IP mode = Client, port 502) | Newer firmware: Modbus is part of the standard `drv_fwex` driver |

- **IP field:** a dotted IPv4 address, **or an IP Index Table number** (e.g. `mtcpip://UINT/400128/3/17`).
- **Unit ID over TCP:** **255 (or 0)** addresses the device itself; 1–247 addresses a serial device behind a TCP gateway.

**App behaviour:** the app supports both, chosen in an **export profile setting** (`tcp_mode: ip_in_address | ip_in_driver`). The default is `ip_in_address`, which matches the company's field practice (MOXA sheet). Port: 502 (not part of the address in either form).

## 4. Other address forms (pass-through only)
| Form | Use | Confidence |
|---|---|---|
| `bacnet://` (empty) | Spare / unbound point | CONFIRMED |
| `exp:#<program>/<refname>` | Link to another control program's point | CONFIRMED |
| *(blank)* | No address | CONFIRMED |

---

## 5. Data type keywords: complete table

| Keyword | Meaning | Register ranges (5-digit / 6-digit) | Regs | Read FC | Microblocks | Confidence |
|---|---|---|---|---|---|---|
| `Uint` | Unsigned 16-bit, 0–65535 | 30001–39999 / 300001–365535 (input), 40001–49999 / 400001–465535 (holding) | 1 | 04 / 03 | ANI; ANO (holding only) | CONFIRMED |
| `Sint` | Signed 16-bit, −32768–32767 | same | 1 | 04 / 03 | ANI; ANO (holding) | DOCUMENTED |
| `Uint32` | Unsigned 32-bit | same | **2** | 04 / 03 | ANI; ANO (holding) | DOCUMENTED; word order O1 |
| `Sint32` | Signed 32-bit | same | **2** | 04 / 03 | ANI; ANO (holding) | DOCUMENTED; word order O1 |
| `Float` | IEEE-754 32-bit ("value with decimal point") | same | **2** | 04 / 03 | ANI; ANO (holding) | DOCUMENTED; word order O1 |
| `BIT0`…`BIT15` | One bit of a 16-bit register | input or holding | 1 | 04 / 03 | BNI (input/holding); **BNO (holding)** | DOCUMENTED; LSB question O2 |
| `Do` | Coil | **1–9999** | 1 bit | 01 (write 05/15) | BNI, BNO | DOCUMENTED |
| `Di` | Discrete input | **10001–19999** | 1 bit | 02 | BNI only | CONFIRMED |

**Not supported** (the app raises an error and suggests an alternative):
- 64-bit integers or doubles. Suggest reading the low 32 bits only and flag rollover, or use a different register the device provides.
- Strings.
- Coils above 9999 and discrete inputs above 19999.

### 5.1 Output rules (the address builder)
1. Use canonical keyword casing as in the table above.
2. Holding/input registers 1–9999 → **5-digit** (`40104`), matching your existing jobs. Registers 10000–65535 → **6-digit** (`420212`).
3. Coils → plain number (`modbus://Do/33/4` = coil 33).
4. Discrete inputs → `1xxxx` (`modbus://Di/10004/4`).
5. 32-bit types → lower register of the pair.
6. Decimal only. Hex datasheet addresses are converted.

### 5.2 Compatibility rules (validator)
| Rule | Check | Severity |
|---|---|---|
| V14 | Keyword vs register range (table above) | error |
| V15 | Keyword vs microblock (ANO/BNO only on holding registers or coils; `Di` input only) | error |
| V16 | Write to an input register (3xxxx) or discrete input | error |
| V17 | 32-bit type at N while N+1 is used by another point | error |
| V18 | Unit ID outside 1–247 (serial) or 0–255 (TCP) | error |
| V19 | TCP: invalid IPv4 address or index; more than 60 distinct TCP devices per controller | error |
| V20 | Register outside the documented ranges (coil > 9999, DI > 19999, register > 65535) | error |
| V21 | `BITn` with n outside 0–15 | error |
| V22 | Non-canonical casing / typo keyword (`UNIT`, `DI`) | info, auto-fix |
| V23 | String doesn't match the grammar | error |
| V24 | More than 800 Modbus points on one controller | error |
| V25 | Ref name: > 40 chars, starts with a digit, uppercase, space, or illegal character | error |
| V26 | 64-bit or string data type requested | error |
| V27 | 16-bit counter (kWh, hours) that will roll over at 65535, or the low 32 bits of a 64-bit register: add a logic note | info |
| V28 | Devices needing different 32-bit word orders on the same driver (the Reverse FLOAT/32-bit setting is driver-wide) | error |
| V29 | Placeholder left in an address (`XX`, `##`, `XXXXXX`) or a hard-coded unit ID that differs from the device's | error |

---

## 6. Address conversion from datasheets

| Datasheet form | Interpretation | ALC output |
|---|---|---|
| `40106` | Holding, 1-based | `40106` |
| `400106` | Holding, 6-digit | `40106` (normalized to house style) |
| `420212` | Holding register 20212 | `420212` |
| `0x0069` / "holding register 105, 0-based" | PDU offset 105 | `40106` |
| `30001` / "IR 0" | Input register | `30001` |
| `Coil 33` / `00033` | Coil 33 | `33` (with `Do`) |
| `10004` / "DI 3 (0-based)" | Discrete input | `10004` |
| ABB parameter `01.06` | Vendor rule | `40106` (16-bit) / `420212` (32-bit) |
| "Status word bit 3" (ABB drives) | ABB maps status word bit *n* to DI `10001+n` | `modbus://Di/10004/<id>` |

### 6.1 Proof from the user's job: ABB status-word bits map to discrete inputs
ABB documents that the status word bits are mapped to discrete inputs 1…16/32, and the ABB Drives profile bit table gives: bit 2 RDY_REF, bit 3 TRIPPED, bit 7 ALARM, bit 9 REMOTE. With DI `10001` = bit 0:

| User's point | Address | Bit | ABB meaning | Match |
|---|---|---|---|---|
| VSD Status | 10003 | 2 | RDY_REF (operating) | ✓ |
| VSD Fault | 10004 | 3 | TRIPPED | ✓ |
| VSD Warning | 10008 | 7 | ALARM | ✓ |
| VSD Remote Control | 10010 | 9 | REMOTE | ✓ |

This confirms both 1-based numbering and the ABB rule. The rule (`DI = 10001 + bit`) goes into the ABB device profile, so the app can turn "status word bit n" in any ABB datasheet into a discrete-input address.

### 6.2 Control word decoding (audit feature)
`control_word_out` = **1279** = `0x04FF` → bits 0–7 and 10 set. In the ABB Drives profile, **bit 7 = RESET, which acts on a 0→1 transition**. A run command is normally 1151 (`0x047F`). If the logic holds 1279 constantly, the drive can't see a new reset edge, so a later fault reset from the BMS won't work until the word drops back to 1151. **Check the CHWP 1 VSD logic**, assuming the drive uses the ABB Drives profile (parameter 5305). The app's audit mode decodes ABB control and status words into bit names automatically.

---

## 7. Field verification plan

All tests are **read-only** unless noted. Use a separate control program `modbus_type_test` on the CHWP 1 VSD (unit 4). Every check is a **numerical comparison**: no drive bit definitions are needed, so results can't be misread.

| Test | Points to create | Pass condition | Settles |
|---|---|---|---|
| T04 | ANI `modbus://Uint/40115/4` (= A), ANI `modbus://Uint/40116/4` (= B), ANI `modbus://Uint32/40115/4` (= C) | **C = A×65536 + B → high word first (ABCD)**. C = B×65536 + A → low word first (CDAB) | **O1 word order** for `Uint32`/`Sint32`/`Float` |
| T07 | ANI `modbus://Uint/40303/4` (= V), BNI `modbus://BIT0/40303/4` … `BIT15` | Each `BITn` equals bit *n* of V counted from the LSB, i.e. (V >> n) & 1. Enter V in the app and it shows the expected bit pattern. | **O2 bit numbering** |
| T03 | ANI `modbus://Sint/40105/4` | Equals the Uint value when < 32768; if Uint ≥ 32768, Sint = Uint − 65536 | `Sint` |
| T06 | ANI `modbus://Float/40115/4` | `No Error` (the value is meaningless on this drive) | `Float` syntax |
| T09 | BNI `modbus://Do/1/4` | `No Error`; equals bit 0 of the control word (1279 → On) | `Do` format, no padding |
| T12 | ANI `modbus://Uint/400104/4` | Same value as `40104` | 6-digit form equivalence |
| T14 | *(first TCP job)* Look at the Modbus driver/protocol page in WebCTRL: is there an IP field per device? | Decide `tcp_mode` | **O3** |
| T16 | *(optional, test device only)* ANO write | Value is written back correctly | **O4** |

If T04 shows **low word first**, check the Modbus driver properties for a word-swap option before planning any workaround. The app's config handles either result.

The app generates this test program as a **"Self-test" schedule export**, so it can be repeated after WebCTRL or driver upgrades.

---

## 8. Grammar (address parser and builder)

```regex
# Serial
^modbus[12]?://(?P<type>uint|sint|uint32|sint32|float|bit0?(?:[0-9]|1[0-5])|do|di)/(?P<reg>\d{1,6})/(?P<unit>\d{1,3})$
# TCP, ip_in_address mode
^mtcpip://(?P<type>…)/(?P<reg>\d{1,6})/(?P<unit>\d{1,3})/(?P<ip>(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}|\d{1,3})$   # IPv4 or IP Index Table number
```
The regex is compiled case-insensitive. After matching, range checks run (V14, V20). Audit mode rejoins wrapped report text before parsing.

---

## 9. Config: `backend/app/config/alc_datatypes.yaml`

```yaml
protocols:
  rtu: { template: "modbus://{type}/{register}/{unit}", verified: true }
  tcp:
    mode: ip_in_address          # O3: ip_in_address | ip_in_driver
    ip_in_address: "mtcpip://{type}/{register}/{unit}/{ip}"
    ip_in_driver:  "modbus://{type}/{register}/{unit}"
    port: 502
    max_connections: 60
    verified: false

registers:
  base: 1                        # CONFIRMED
  output_digits: auto            # 5-digit <= 9999, else 6-digit
  six_digit_accepted: true       # DOCUMENTED (T12 to confirm)
  hex_allowed: false

limits:
  points_per_controller: 800
  refname_max: 40
  refname_pattern: "^[a-z][a-z0-9_-]{0,39}$"
  unit_id: [1, 247]

word_order_32bit:                # O1: driver-wide setting
  setting_name: "Reverse FLOAT/32 bit Integer"   # LGR driver; OptiFlex name TBC (O5)
  default_when_no: low_first      # inferred from company sheet; T04 confirms
  when_yes: high_first
bit_lsb_is_0: null               # O2 -> T07

datatypes:
  Uint:   { regs: 1, signed: false, ranges: [[30001,39999],[300001,365535],[40001,49999],[400001,465535]], in: [ANI], out: [ANO], verified: true }
  Sint:   { regs: 1, signed: true,  ranges: same_as_Uint, in: [ANI], out: [ANO], verified: false }
  Uint32: { regs: 2, signed: false, ranges: same_as_Uint, in: [ANI], out: [ANO], verified: false }
  Sint32: { regs: 2, signed: true,  ranges: same_as_Uint, in: [ANI], out: [ANO], verified: false }
  Float:  { regs: 2, ieee754: true, ranges: same_as_Uint, in: [ANI], out: [ANO], verified: false }
  BIT:    { n: [0, 15], ranges: same_as_Uint, in: [BNI], out: [BNO], out_tables: [holding], verified: false }
  Do:     { ranges: [[1, 9999]], in: [BNI], out: [BNO], verified: false }
  Di:     { ranges: [[10001, 19999]], in: [BNI], out: [], verified: true }
unsupported: [int64, uint64, float64, string]
case_insensitive_input: true
```
"Writes go to holding registers only" is enforced by V15/V16.

---

## 10. Sources
- User's WebCTRL Network IO report, CHWP 1 VSD (07/12/2026): CONFIRMED items
- [ALC WebCTRL Modbus cut sheet (2026)](https://www.automatedlogic.com/en/media/ALC_Modbus_Cutsheet_01202026_tcm702-286671.pdf): data types, no 64-bit, 800 points
- [ALC Modbus Integration Guide (2012 mirror)](https://pdfcoffee.com/modbus-integration-guide-pdf-free.html): address template, `BITn` 0–15, 6-digit ranges, `mtcpip://`
- [Carrier i-Vu Link / Open Link Modbus Integration Guide](https://www.shareddocs.com/hvac/docs/1000/Public/0C/11-808-515-01.pdf): `modbus://UINT/40128/26`, Float = 2 registers (use lower), BNO `BITn`, decimal only
- [Carrier i-Vu XT / TruVu Modbus Integration Guide](https://www.shareddocs.com/hvac/docs/1000/Public/09/11-808-695-01.pdf): `drv_fwex`, no 64-bit
- [Carrier Modbus TCP/IP Integration Guide](https://www.shareddocs.com/hvac/docs/1000/Public/07/11-808-399-01.pdf): IP in driver properties, port 502, Do 1–9999, Di 10001–19999
- [Carrier Modbus EIA-232/485 Integration Guide](https://www.shareddocs.com/hvac/docs/1000/Public/0E/11-808-398-01.pdf): Do 1–9999, Di 10001–19999
- [HVAC-Talk: Modbus/TCP address format for ALC](https://www.hvac-talk.com/threads/modbus-tcp-address-format-for-alc-logicbuilder.872532/): `mtcpip://` example
- [ALC OptiFlex Modbus integration page](https://www.automatedlogic.com/en/products/webctrl-building-automation-system/integration/modbus-protocol/): 60 TCP connections, register types
- [Microblock Reference (ALC/Carrier)](https://www.shareddocs.com/hvac/docs/1000/Public/02/11-808-678-01.pdf) and [WebCTRL help: Binary Network Input](http://hvac.tsu.edu/_common/lvl5/help/webctrl/25376.htm): ref name max 40, lowercase, no leading digit
- [EIKON LogicBuilder v5 manual](https://dokumen.tips/documents/eikon-logicbuilder-v5-user-manual.html): ref name characters
- [ABB ACH550 EFB manual](https://library.e.abb.com/public/25ba8ab3f04e2266c12572e9004ffafe/EN_ACH550_EFB_D.pdf): status word → discrete inputs, control word → coils 1–16, bit 7 RESET (0→1)
- [ABB ACH550 status word table](https://www.manualslib.com/manual/1520703/Abb-Ach550-01.html?page=164): bit definitions
- [ABB TN062](https://library.e.abb.com/public/bcf106976d444604a93646d66c32bbca/Technical_Note_062_Modbus_registers_for_550_to_580_series_conversion.pdf)
