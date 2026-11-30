# Customer presentation data: `cabinet-studio.presentation/1`

Added in work package 6.4. This is the customer-safe shape of a design presentation, produced by `presentationData()` in `src/model/presentation.ts` and serialized by `presentationJson()`. The downloadable package (`packageHtml()`), the full-screen Present view and the portal's priced designs are all made from it. A later reader, such as Cabinet Studio Mobile's Presenting mode on the iPad, can read the same data without reaching the job file. No mobile code exists; this only fixes the shape.

## What it holds

| Field | Meaning |
|---|---|
| `schema` | `"cabinet-studio.presentation/1"`. It changes only when a field changes meaning or is removed; adding a field doesn't change it |
| `reference` | The presentation's reference, `P-XXXXXXX`. It's derived from the plan and the exact designs shown (their ids and revision fingerprints), so a changed design gives a new one |
| `issued`, `date` | The issue date as `YYYY-MM-DD`, and as the customer reads it |
| `title`, `client`, `notes` | In the customer's terms, written by the owner |
| `cover` | The featured picture (id, name, design), or absent |
| `alternatives[]` | Only designs cleared for the client. Each has `id`, `name`, `fingerprint` (the revision fingerprint approvals and the production release record), `ref` (`XXXX-XXXX`, the first 8 of the fingerprint), `price`, `deposit`, `areas` (scope), `materials`, `compare` (finish, doors, hardware, tops, lighting) and `pictures[]` |
| `pairs[]`, `lighting[]` | The same view of each design, and the same view by day and evening (model renderings only) |
| `options[]` | Optional upgrades offered, with their customer prices |
| `disclaimers[]` | The fine print (the proposal governs; the AI-picture notice when one is shown) |

**Pictures:** in the JSON they're by `id` and `name` only. The package embeds them as data URLs; the app and the portal store them as assets. An AI-enhanced picture carries `label` and `disclaimer` and is always beside the model rendering it was made from.

## What it never holds

The structure checks (`privateFields`) and the text checks (`customerFindings`) run on both the HTML and the JSON. Excluded:
- costs, labor, labor standards and hours, margins, markups, overhead and rates;
- manufacturing detail and suppliers;
- administrative details and credentials;
- internal (uncleared) alternatives, and pictures of designs as they no longer are.

## Rules a reader keeps

1. **Show only what's in it.** Don't add prices, alternatives or pictures from elsewhere.
2. **Matching a document to a design:** use `alternatives[].fingerprint` or `ref`. These match the proposal's design fingerprint, the signature's `signed_design`, drawing approvals and the production release.
3. **Recording what was shown:** use `shownRecord()`, the reference, each design's fingerprint and the picture ids, as the app's presentation log does.
4. **When the job changes,** make the presentation again. The reference changes with any design change the customer would see.

Tested by `npm run check:presentation`.
