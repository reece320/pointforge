# PointForge website: strategy and UX architecture

*8 December 2026 · for the site at https://reece320.github.io/pointforge/ (app moves to `/app/`)*

## The job of the site

One page that lets a BMS engineer decide, in under a minute, that PointForge understands their problem, then gets them into the app. It is not a SaaS landing page: there's no pricing, no sign-up and no testimonials. The audience distrusts marketing and trusts evidence, so the site proves itself by working.

## Who reads it, and what each needs

| Reader | Arrives asking | Needs to see | Goes to |
|---|---|---|---|
| **BMS technician / commissioning engineer** (primary) | "Will this save me retyping and re-checking addresses?" | Their own failure modes named precisely; the onsite flow; offline; install steps | Open the app → install |
| **Controls engineer / lead** | "Can I trust what it generates? Who controls the library?" | How addresses are built and checked; validation rules; library status levels; review through GitHub | Repository, scope documents |
| **Operations / engineering manager** | "What does it change for jobs?" | Fewer site revisits; a library that improves with each job; it's free, internal, and the code is open to read | Passes the link on |

## Positioning

**PointForge turns Modbus register maps into ALC WebCTRL point schedules, and checks them on site.**

Message hierarchy:
1. *Accuracy by construction.* The address is built from what the document means, not copied from what it says.
2. *Built for the plant room.* Entry mode, copy keys, offline, probe points.
3. *A library that gets better.* 198 devices today, every point labelled with how sure we are.

Voice: an experienced commissioning engineer talking to a peer. It's specific and numeric and uses the trade's own words: register, offset, word order, unit ID, microblock, EIKON. It doesn't oversell. Where something is unverified, it says so; the status ladder is shown as it is (5,455 draft points, 173 reviewed, 9 field-verified).

## Design concept

**The site behaves like a controls submittal.** Engineers read drawings and schedules all day, so the page borrows their structure:
- **Schedule rows** are the main visual. The hero is a live schedule line being "forged": datasheet text → numbering convention → canonical register → ALC address.
- **Defect-report cards** for the failure modes: symptom, cause, what the app does.
- A **title block** as the footer: project, revision, date, source.

The palette and type match the app, so the site and the tool read as one product:
- **Colour:** stone `#e7e4df`, ink black, brick `#c8371e` as the single accent (reserved for the generated address and primary action), and night `#171513` for dark mode.
- **Type:** Schibsted Grotesk for text. IBM Plex Mono is used only where the content is literally code: addresses, registers, ref names.

## Information architecture (one page, anchored sections)

1. **Hero:** the claim, plus the *forge*. A working widget runs the real address engine on four real library examples (ABB parameter number, Schneider 1-based register, Eastron Modicon number, Carlo Gavazzi hex offset). It has a "try your own" mode. Calls to action: Open the app, How it works.
2. **Where Modbus jobs go wrong:** four defect cards. Off-by-one numbering, swapped word order, scaling, hand-typing.
3. **On site, in five steps:** the app's actual workflow, with what you do and what the app checks at each step.
4. **When a value looks wrong:** a live diagnosis demo (the real engine). It defaults to the classic swapped-word case, 770,048,000 instead of 11,750.
5. **The device library:** real counts by category, the status ladder, and how site findings come back into the library.
6. **Engineering you can audit:** one address grammar, round-trip guarantee, Python/browser parity, the 18 validation rules, open repository.
7. **Install:** offline behaviour and install steps per device.
8. **Title-block footer.**

Navigation: a slim top bar with four anchors plus *Open the app*, and no hamburger. Below 600 px the anchors hide and only the brand and *Open the app* remain; the page is short enough to scroll.

## Decisions and why

- **The live engine is the proof.** Every number on the page is computed from the real library or engine at build time. No invented figures.
- **No screenshots of the app.** They age quickly and look generic. The working widgets show the product better.
- **The app moves to `/app/`.** The site takes the root. A small self-removing service worker at the root clears the old cached copy for anyone who opened the app before the move.
- **No analytics, cookies or forms.** There's nothing to consent to, and it's an internal tool on a public URL.

## Success measures

- A first-time engineer can say what it does after the hero alone.
- Most visits continue to `/app/`.
- Technicians install it on the first visit (watch for "how do I install" questions; there should be none).
