# Shop drawing and print audit (December 2026)

The owner asked for this audit while fabricating the pilot job. That day the pilot job got
a hand-built compact packet: 8 US Letter landscape pages, generated outside the app from the
app's own parts list. This document covers three things: what the app prints today, why it
uses so much paper, and how the permanent redesign will be built. Job names, prices and
client details are left out on purpose.

## 1. What the app prints today (pilot job, 10 cabinets)

| Output | Paper | Pages |
|---|---|---|
| Shop packet (drawings, face frame assembly, job materials) | 11 × 17 | 37 sheets (S1–S37) |
| Cut lists (plywood diagrams, face frame list, labels) | Letter | separate file |
| Solid stock list (print) | Letter | 16 |
| Furniture engineering sets (table, bench) | Letter | 7 + 8 |
| Door order | Letter | 1 |

The 10 cabinets come in 6 distinct variants: 3 identical bases, 2 end bases (mirror images),
3 identical uppers and 2 end uppers (mirror images). 30 of the 37 shop sheets are spent on
those 6 variants, 5 sheets each: shop drawing, front elevation, parts & assembly, assembly
and face frame assembly. The compact packet carries the same cabinet information on 2 family
pages plus one face-frame table.

## 2. Why it uses so much paper (measured against the pilot packet)

1. **One drawing per page, always.** Each sheet in `src/drawings/sheets.ts` and `packet.ts`
   (the `sheet()` helper) is one full page. A small front elevation still gets a tabloid page
   to itself.
2. **The title block repeats on every sheet.** `titleBlock()` prints the full address, licence
   numbers and client block on all 37 sheets. A one-line strip would do on continuation sheets.
3. **Variants are not families.** Cabinets are grouped only when they are completely identical.
   Two end cabinets that differ in width and stile from the typical cabinet each get their own
   5 sheets. There is no shared drawing with a dimension schedule beside it.
4. **Repeated notes.** The face-frame assembly steps (6 bullet points), the side-panel
   machining notes and the hardware placement are printed again for every variant: 6 times on
   the pilot job.
5. **Related information is split up.** The face frame, its door sizes and its hinge-plate
   positions are on different sheets. Door sizes are not on the face-frame sheet. The cut lists
   are a different file on different paper.
6. **Differences are hard to spot.** A cabinet 1/16" narrower than its neighbours is drawn at
   the same scale and in the same weight as the others. Nothing marks the difference, so the
   reader has to compare numbers sheet by sheet. The compact packet marks it in bold, underlined
   and with ◆, so it survives grayscale printing.
7. **No operation reports.** Parts are listed per cabinet, not per shop operation. Nothing
   consolidates "all 3/4" sides 15-1/4 × 26 (B1×2 … B5×2)" into one line with traceability.
8. **Fixed paper.** Shop sheets are drawn for 11 × 17. Letter output is a scaled-down copy, not
   a re-flowed layout.

## 3. Industry practice (what the comparable programs offer)

- **Mozaik Manufacturing:** automatic, user-templated assembly sheets and part drawings;
  standard cut list reports for case parts, door stiles and rails, face frames and drawer
  boxes; a custom cut list editor with selectable columns.
  ([product](https://www.mozaiksoftware.com/products/additional-features-mozaik-manufacturing),
  [14.1 notes](https://mozaik1737578628.zendesk.com/hc/en-us/articles/42885858589585))
- **Cabinet Vision:** user-definable assembly, elevation and part sheets; a custom report
  editor; door list and stile-and-rail reports; custom label fields.
  ([xReporting](https://hexagon.com/products/cabinet-vision-xreporting))
- **Microvellum:** master cut list, subassembly list, door and drawer-front details, drawer box
  list, sheet stock and purchase orders; a report designer.
  ([reporting](https://microvellum.com/solutions/reporting))
- **Cabinet Pro:** user-defined cut lists, door and material reports, assembly sheets and a
  custom report centre (from vendor summaries only).

All four share the same pattern: the model owns the dimensions, and reports are configurable
views of it, grouped by assembly or by operation.

## 4. Plan for the permanent redesign (branch `feature/compact-shop-packet`)

The build order follows the owner's priorities. Each step ships on its own and is
verified against the pilot job and fictional fixtures.

| Step | Work | Acceptance |
|---|---|---|
| P4 | Persistent cabinet IDs (already `name`, e.g. B1) shown the same way everywhere; `families.ts` classifies A identical / B same construction, different dimensions or handing / C different construction, from part signatures (name, material, T × W × L, notes, stile order, machining), never from appearance | Fixtures 1/32", 1/16", 1/8" narrower land in B and are flagged; a different shelf count or finished end lands in C |
| P5 | Run overview sheet: elevation from part boxes, width string, W/H/D schedule, families, exceptions in bold + ◆ | A 1/16" difference visible in grayscale |
| P6 | Compact family sheets: typical front + section beside the per-variant dimension schedule; shared machining and assembly notes printed once | No note printed twice in a packet |
| P7 | Operation reports 1–10 with consolidated quantities and source IDs; rough and finished sizes kept separate | Part-count reconciliation against `buildParts` exact |
| P8 | Print presets: compact shop (default), detailed engineering, customer/installation; Letter portrait/landscape and 11 × 17; compact title strip; page count in preview | Pilot shop packet ≤ 10 Letter pages with no information lost |
| P9 | Eagle report: supplier PDF + CSV, quote request vs approved order, revision comparison, hinge-cup location, handing | Pilot door order reconciles to face-frame openings |
| P10 | Verification: old vs new page count, reconciliation, Codex review; frameless, corner, tall and furniture fixtures | All existing suites pass, new checks added |

Rules for all of it: dimensions come only from the model (`buildParts` sizes and boxes). The
presentation layer does no new geometry arithmetic. Issued drawings, signed prices and project
geometry are not changed.
