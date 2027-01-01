# Work package CS-678: house floor plans (phase 1 and 2)

Owner decision (2027-01-01): whole-house plans become part of Cabinet Studio, to quote whole-house millwork and casework and to produce permit floor plans. Floor plans come first. Elevations, sections and electrical plans are later phases and are not in this package.

Branch `feature/house-plans` from `2f11c04` (the compact shop packet checkpoint). Nothing here changes cabinets, furniture, pricing or existing job files.

## Scope

**Phase 1: house model** (`src/model/house.ts`, optional `Project.house`)
- Levels; walls as straight segments of any angle, each with thickness, a reference face and a status: existing, new, or to be removed.
- Openings in walls: door (single, double, pocket, bypass, bifold, cased opening) or window, with width, height, swing, and offset along the wall.
- Rooms as named spaces found from the walls that enclose them, with area.
- Fixtures drawn on the plan (toilet, tub, shower, vanity, washer and dryer), each a symbol with size and position.
- Entry by dimension strings: a wall is started from a point and drawn by length and angle, or placed from its distance off other walls. An optional scan underlay, scaled from two points with a known distance, is for checking only; dimensions never come from the underlay.
- Every dimension carries its source: original plan, field-measured, or proposed. Field measurements win.

**Phase 2: permit floor plans** (`src/drawings/housePlan.ts`)
- Existing, demolition and proposed floor plans at 1/4" = 1'-0" on 11 × 17 or 24 × 36: walls hatched by status, doors with swings, windows, fixtures, room names and areas, exterior dimension strings (overall and by opening), interior dimensions, wall legend, general notes and title block.
- PDF through the existing sheet pipeline, plus a DXF export with layers (walls existing/new/demo, doors, windows, fixtures, dimensions, text).
- A plan QA check: strings that don't add up, walls that don't meet, openings wider than their wall, rooms that don't close.

Later (not in this package): linking cabinet rooms to house rooms (phase 3), whole-house millwork takeoff, elevations and electrical.

## Rules

- Existing projects load unchanged: `house` is optional, and a project without it behaves exactly as before.
- Geometry lives in the model; the drawings only present it (no dimension calculated in the drawing layer).
- Tests use a made-up house. The pilot job's plan and scan stay private, outside the repository.
- Drawings for a permit do not size structure: headers, beams and bearing walls are noted for the building official or an engineer.

## Tests (new `check:house`)

- Walls: lengths, angles, joins; a 45° wall's length and end points.
- Openings: positions, clearances, and that a double door reads as one opening of its total width.
- Rooms: closed outlines and areas for a made-up plan with an angled closet.
- Dimension strings: every exterior string adds up to its overall.
- Drawings: every wall, opening and room appears; nothing falls outside its sheet; the DXF has the expected layers and entity counts.
