# Cabinet Studio Mobile: data contracts

Status: M0 contracts refined during M1 for later packages. These are the shapes shared by the iPhone, the iPad, the portal field-sync service and Cabinet Studio on the Mac. TypeScript notation, as in `src/model`; the Swift models mirror them field by field, and a check like `check:clock` will compare them (M3).

**General rules:**
- every id is a stable UUID string, chosen where the record is first made;
- times are milliseconds since 1970 (UTC);
- lengths are inches (doubles) unless a field says meters (raw capture data);
- every record has `rev` (a counter) and `updatedAt`;
- new fields are optional, so older files keep loading.

## 1. Property, floors and rooms

```ts
interface Property {
  id: string;                 // persistent: the customer's house
  clientKey?: string;         // the client record it belongs to
  label: string;              // "123 Sample Lane" or "Main house"
  floors: Floor[];
  rev: number; updatedAt: number;
}
interface ProjectPropertyLink {
  projectId: string; propertyId: string;
  rooms: { roomId: string; captureId: string; captureRev: number; designRoomId?: string }[];
  rev: number; updatedAt: number;
}
interface Floor {
  id: string; label: string;  // "First floor", "Basement"
  level: number;              // 0 = entry level, -1 basement, 1 second floor
  /** Floor-to-floor placement relative to level 0, once aligned (manual or measured); unset = not aligned. */
  elevation?: { inches: number; source: 'manual' | 'estimated' };
  rooms: Room[];
}
interface Room {
  id: string;                 // persistent across rescans
  label: string;              // "Kitchen"
  /** The room's place on its floor: a 2D transform in the floor's plan (inches, degrees), and how it was set. */
  placement?: { x: number; z: number; rotation: number; source: 'roomplan' | 'manual' | 'none' };
  /** The capture this room currently shows; earlier ones stay in `captures`. */
  currentCapture?: string;
  captures: string[];         // Capture ids, oldest first
  /** Rooms it opens into (shared openings or walls), from the structure or set by hand. */
  adjacent?: { roomId: string; via: 'opening' | 'wall' | 'manual'; openingId?: string }[];
}
```

One property can serve several projects. Each project links its selected rooms and exact capture revisions. Advancing one link does not rewrite another project's link or share additional property data (MS-015).

## 2. Captures: original geometry, kept

```ts
interface Capture {
  id: string; roomIds: string[];         // one room, or several from one multi-room session
  floorId: string;
  app: 'Cabinet Studio Mobile'; appVersion: string; device: { id: string; model: string; lidar: boolean };
  capturedAt: number;
  /** The original data, untouched: RoomPlan's CapturedRoom JSON (Codable, iOS 17), its CapturedRoomData when kept for reprocessing, and the USDZ. */
  raw: { capturedRoom?: AssetRef; capturedRoomData?: AssetRef; structure?: AssetRef; usdz?: AssetRef };
  /** Interruptions in the session (tracking lost, relocalized), so a reviewer knows where to look. */
  events?: { at: number; kind: 'trackingLimited' | 'relocalized' | 'resumed' | 'stopped'; note?: string }[];
  /** The simplified plan for Cabinet Studio, derived from raw: every wall and opening at full precision (no rounding). */
  plan: PlanGeometry;
  /** Where the plan departs from the raw geometry (merged short walls, a curve as segments, an approximated slope). Never empty when anything was approximated. */
  approximations: { what: string; detail: string }[];
  /** Reviewed links from the superseded revision; ambiguous and missing matches remain unresolved. */
  geometryReconciliation?: {
    kind: 'wall' | 'opening'; previousId: string; currentId?: string;
    status: 'matched' | 'ambiguous' | 'missing'; reviewedAt?: number; reviewedBy?: string;
  }[];
  /** Replaces an earlier capture of the same room (selective rescan). */
  supersedes?: string;
  rev: number;
}
interface PlanGeometry {
  units: 'inches';
  walls: { id: string; start: [number, number]; end: [number, number]; height: number; curved?: boolean }[];
  openings: { id: string; kind: 'door' | 'window' | 'opening'; wall?: string; center: [number, number, number]; width: number; height: number; sill: number }[];
  objects?: { id: string; category: string; center: [number, number, number]; size: [number, number, number] }[]; // RoomPlan objects: appliances, cabinets, fixtures (obstructions)
  corners: { walls: [string, string]; at: [number, number]; angle: number; outOver24: number }[];
  ceiling: { min: number; max: number; sloped: boolean };
}
```

Geometry IDs are scoped to their capture revision. Existing references retain the original revision. An explicit reconciliation record is required before a reference is moved to a new revision (MS-016).

**Rectangles are never silent.** When Cabinet Studio turns a capture into its rectangular design room, it:
- keeps `designRoomId ↔ capture`;
- writes the approximation list into the job, not only on the import screen;
- leaves `raw` and `plan` unchanged.

## 3. Measurements, with provenance

```ts
type Standing = 'estimated' | 'needsVerification' | 'verified' | 'approved';
interface Measurement {
  id: string; projectId: string; propertyId?: string; roomId?: string;
  /** What was measured: a wall, an opening, a utility, an item, or free text. */
  subject: { kind: 'wall' | 'opening' | 'utility' | 'ceiling' | 'item' | 'other'; ref?: string; capture?: { id: string; rev: number }; label: string };
  inches: number;             // parsed; the text as entered is kept too
  text?: string;
  standing: Standing;
  /** estimated: from a capture (id and revision); verified: tape, laser (and its model), or other. */
  source: { kind: 'lidar'; captureId: string; captureRev: number } | { kind: 'tape' | 'laser' | 'other'; tool?: string } | { kind: 'legacy'; importId: string };
  by?: { device: string; person?: string }; at?: number; // May be unknown on legacy imports only
  /** Approved only in Cabinet Studio on the Mac, against a design revision (designFingerprint). */
  approval?: { at: number; designFingerprint: string; releaseCheckId?: string };
  supersedes?: string;        // the earlier value it replaces (kept)
  note?: string;
  rev: number;
}
```

**Rules:**
- `standing: 'estimated'` can't become `'approved'`. Approval needs a `'verified'` value, or a new verified entry referring to it.
- A parseable legacy value with insufficient provenance is `needsVerification`. Preserve its original text and provenance gaps. A verified successor requires an identified observer/device, time and measurement method. Keep unparseable text as an import review item (MS-020).
- The portal rejects an `approval` set from a device.
- Cabinet Studio's release field checks accept only an approved value, which the owner gives in the release panel.

## 4. The Visit, extended (not replaced)

Today's `Visit` (`src/model/meeting.ts`) has `id`, `at`, `notes`, `site`, `utilities`, `sketches` (Dropbox paths), `summary` and `selections`. It gains optional fields; nothing is renamed or removed.

```ts
interface Visit {
  // existing: id, at, notes, site, utilities, sketches, summary, selections
  meetingId?: string;         // stable; replaces "today's visit" as the key (visitToday stays for old ones)
  propertyId?: string; roomIds?: string[];
  kind?: 'consultation' | 'site visit' | 'measure' | 'presentation';
  attendees?: string[];
  requirements?: { id: string; text: string; roomId?: string; priority?: 'must' | 'want' | 'maybe' }[];
  /** Assets by id (photos, sketches, voice notes, inspiration), each with a caption and room. */
  assets?: { id: string; asset: AssetRef; kind: 'photo' | 'sketch' | 'voice' | 'inspiration' | 'markup'; roomId?: string; caption?: string; customerVisible?: boolean }[];
  measurementIds?: string[];
  /** Notes split by who may see them: private stays in Working mode, customer-visible can be presented. */
  customerNotes?: string;
  followUps?: { id: string; text: string; who: 'shop' | 'customer'; due?: string; done?: boolean }[];
  /** Where it came from, for the merge. */
  origin?: { device: string; app: string; appVersion: string };
  rev?: number; updatedAt?: number;
}
```

- **Sketches:** existing `sketches` (Dropbox paths) are read as assets without an id. New ones use `assets`.
- **Utilities:** each utility gains optional `roomId`, `captureId` and `position3d` (from a scan), and keeps `wall`, `offset` and `height`.

## 5. Assets

```ts
interface AssetRef { id: string /* sha256 of the bytes, hex */; kind: string; bytes: number; mime: string; name?: string }
```

- **Ids:** the id is the content hash, so the same file always has the same id and is stored once.
- **Authorization:** requests carry a project ID and require both device access to that project and its grant for the asset. A known hash never confers access (MS-017).
- **Upload:** `begin`, then `part`s, then `commit`, verified against the hash.
- **On the device:** an asset is never deleted before the service has acknowledged it.

## 6. Sync envelope

```ts
interface FieldOp {
  opId: string; device: string; at: number;          // when it happened on the device
  projectId: string;
  record: 'visit' | 'measurement' | 'capture' | 'property' | 'projectPropertyLink' | 'annotation';
  id: string; baseRev?: number;                      // the revision it edits (absent: a new record)
  body: unknown;                                     // the record, as above
}
type FieldAck = { opId: string; ok: true; rev: number } | { opId: string; ok: false; conflict?: { current: unknown; rev: number }; error?: string }
```

- **Idempotent:** the same opId twice returns the first answer, as the Shop Clock does.
- **Stale edits:** a stale `baseRev` returns the current record, and nothing is overwritten.

- **Nearby:** require an encrypted session between mutually authenticated devices, user confirmation bound to the session, and authorization for its selected project before any inventory or payload is exchanged (MS-018).
- **Revocation:** the service rejects future requests after revocation. A reachable client can attempt local cleanup. An offline device may retain its local copy (MS-019).

## 7. Field snapshot (down, from the Mac)

```ts
interface FieldSnapshot {
  projectId: string; code: string; publishedAt: number; designFingerprint: string;
  client: { name: string; address?: string; phone?: string; email?: string };
  property?: Property; propertyLink?: ProjectPropertyLink; visits: Visit[];
  selections?: { id: string; title: string; options: { id: string; label: string; price?: number }[] }[];  // customer prices only
  estimate?: { low: number; high: number; basis: string };                                                    // a range, never costs or rates
  presentation?: { assets: AssetRef[]; pages: { title: string; asset?: AssetRef; text?: string }[] };         // customer-safe
  /** Present only in the Working projection; never in Presenting. */
  working?: { privateNotes?: string; measurements?: Measurement[]; rateCard?: unknown };
}
```

- **Property projection:** include only rooms, revisions and assets linked to and authorized for the snapshot’s project.
- **Built by:** Cabinet Studio, through one filter shared with `presentation.ts` and `customerSafe.ts`.
- **Never included:** costs, labor, hours, margins, markups, overhead, supplier prices, other customers, credentials.

## 8. Compatibility with CJC Room Scan files

| File | Read by | How |
|---|---|---|
| ScanFile v1 and v2 (`app: "CJC Room Scan"`) | Cabinet Studio (today, `roomScan.ts`); Mobile (import, M2) | Mobile M2-A preserves the original file as a legacy source and uses its exact supplied plan coordinates. RoomPlan `raw` assets are unavailable in that file. Legacy-rounded measurements remain estimates and entered sizes go to review. The existing desktop rectangular conversion follows its own compatibility path. |
| A `.csproperty` package (M3) | Mobile, Cabinet Studio (M7) | `manifest.json` (Property, Captures, Measurements, Visits) plus assets by hash |
| CapturedRoom JSON or USDZ alone | Mobile | As a raw capture, without a plan until processed |


### M2-A local revision storage

- The native archive takes stable property, floor and room UUIDs supplied by the caller. Import and retry reuse those IDs. A different file for the room adds a new capture UUID, a room-local revision number and an explicit link to the previous capture. Byte-identical reimports return the original revision. A project may later link to that exact capture without moving other references.
- The archive commits a single record per local revision with its exact original JSON bytes and a SHA-256 digest. The derived plan is decoded from those bytes. Pending writes are ignored on reopen. Damaged or missing revisions leave an accessible verified prefix of files and require recovery before another append. Here a verified file means its stored bytes passed integrity checking. The dimensions in it remain estimated.
- Legacy wall endpoints stay in their original x/z coordinates and openings retain their x/y/z centers and original wall references. Incomplete walls stay incomplete. Missing opening parents are marked for review. A legacy ceiling value supplies only the reported maximum. Camera alignment, minimum height and slope require a separate observation. The old export already rounds geometry, so preserving its values cannot recover the original precision.
- Automatically derived values carry `estimated` standing. Entered legacy text is retained with `needsVerification` for review, including text that may not parse. A field-verified successor needs an identified observer or device, method and time. Manufacturing approval is a separate desktop release action against a specific design revision.
- The local schema is private to the iOS archive. A future RoomPlan adapter will retain the original `CapturedRoom` JSON and USDZ assets separately from its derived plan. A shared property or capture interchange format still needs contract review before desktop or portal adoption. [Apple CapturedRoom documentation](https://developer.apple.com/documentation/roomplan/capturedroom)


### M2-B local room catalog

The iOS app saves the property, floor and room labels and their UUIDs in its private Application Support catalog. Imports and revision reads require an exact property/floor/room membership match. Review uses the plan decoded from the original archived bytes. The viewport applies translation and uniform scale to those coordinates. Missing opening links stay unresolved, and offline imports stay estimated.

Catalog publication is atomic. A damaged catalog is surfaced and preserved. The archive still lacks an independent manifest for detecting a missing final revision, authenticated metadata, cleanup of abandoned staging files, and limits for large inputs. Both formats are local. A future interchange schema needs shared review before desktop or portal use.


### M2-C local RoomPlan capture

Legacy revisions keep their schema-1 records and original JSON. A schema-2 RoomPlan revision adds a RoomPlan-native view of geometry and two local asset files, `captured-room.json` and `room.usdz`. The revision record is published after both files are stored and checked. Each stored asset has a SHA-256 digest. If a referenced file is missing or damaged, the app retains access to the valid earlier revisions and blocks further appends until recovery.

Geometry keeps RoomPlan meters, each surface's column-major local-to-capture matrix, dimensions, local polygon corners, curve parameters, native IDs, parents and the reported story. A reported native story does not replace the app's selected floor. Missing or non-wall opening parents remain unresolved. The retained `CapturedRoom` JSON carries the remaining native fields. `CapturedRoomData` (the pre-build input) is outside this increment. Captured measurements remain estimated.

The local formats do not update the proposed shared interchange, which uses inches for its derived plan. Digest coverage applies to asset bytes. The archive limitations around an independent manifest, metadata authentication, abandoned staging and large inputs remain. [Apple RoomPlan capture results](https://developer.apple.com/documentation/roomplan/capturedroom)
