import type { Appliance } from './appliances';
import type { MantelSpec } from './mantel';

export type WallId = 'back' | 'left' | 'right' | 'front';
export type CabinetKind = 'base' | 'wall' | 'tall' | 'pilaster' | 'shelf' | 'mantel';

/** One horizontal band of the face frame, top to bottom, separated by mid rails. */
export interface FaceRow {
  id: string;
  type: 'drawer' | 'doors' | 'falseFront' | 'open' | 'appliance' | 'hang' | 'shoes';
  /** Face frame opening height. null = share the leftover height with other auto rows. */
  height: number | null;
  /** The row's height stays put when rows are matched or a cabinet is resized. */
  locked?: boolean;
  doors: 1 | 2;
  /** One lift-up door across the opening, hinged at the top on a Blum Aventos HK top lift system (no hinge cups). */
  lift?: boolean;
  shelves: number;
  /** Open rows: vertical dividers splitting it into equal cubbies (0 = none). */
  dividers?: number;
  /** This section's shelves are fixed in dados (horizontal dividers), not adjustable on pins. */
  fixedShelves?: boolean;
  /** Width of the mid rail above this row, when it isn't the cabinet's standard (e.g. a tall rail for a ladder rail). */
  railAbove?: number;
  /** A moulding applied across the rail above this row, centered on it (a chair rail or panel moulding), running on into the next cabinet and wrapping a proud pilaster's band. */
  railMold?: string;
  /** Rail showing between the bottom of that moulding and the opening below it (unset: the moulding is centered on the rail). */
  railMoldBelow?: number;
  /** Hanging and shoe rows: closed with doors (a wardrobe) instead of open; doors = how many. */
  covered?: boolean;
  /** Shoe rows: shelves tipped down to the front (the default) or flat. */
  flatShoes?: boolean;
  /** Hanging rows: how far the rod's center sits below the shelf above it, when not the shop's standard. */
  rodDrop?: number;
  /** Hanging rows: two rods in the one opening, double hang with no shelf between them (the lower one halfway down). */
  rods?: 1 | 2;
  /** What sits in an appliance row: a microwave, wall oven, fireplace insert... */
  appliance?: Appliance;
  /** A solid ledge on the rail above this row, projecting past the face frame: the waist of a one-piece
   *  bookcase with doors below and open shelves above. */
  ledge?: { thickness: number; overhang: number };
}

/**
 * How a case is assembled. top: a base cabinet's front and back stretchers, or a solid top panel
 * for a clean interior (open or glass-front cabinets, a top that shows from inside). joinery: how
 * the case is fastened (standard = glue and staples, pocket screws from inside on bare exposed ends).
 * shelves: adjustable on pins, or fixed in dados.
 */
export interface CaseBuild {
  top?: 'stretchers' | 'solid';
  joinery?: 'standard' | 'pocket' | 'staples' | 'confirmat';
  shelves?: 'adjustable' | 'fixed';
  /** The inside of the open sections: left prefinished, or scuffed, primed and painted with the millwork. */
  /** Stain grade: stain and clear coat, or clear coat only, on the open sections (cut from the exposed plywood). */
  interior?: 'prefinished' | 'paint' | 'stain' | 'clear';
}

export interface Cabinet {
  id: string;
  name: string;
  kind: CabinetKind;
  wall: WallId;
  /** Distance from the left end of the wall (standing in the room, facing it) to the cabinet's left edge. */
  offset: number;
  /** Height of the cabinet bottom off the floor. */
  elevation: number;
  /** Distance the back of the cabinet stands off its wall (0 = against it); negative = set back into a recess (an open gap in the wall). */
  wallInset?: number;
  /**
   * Freestanding island (a closet island): stands off the wall by wallInset, back finished with a
   * panel in the door style, toe kick carried around the back, top overhanging all four sides.
   */
  island?: boolean;
  /** An island with fronts on both sides: a second case back to back with this one, mirrored, under one top. */
  islandSides?: 1 | 2;
  /** The far side's openings, when they differ from the front's (same as the front when unset). */
  backRows?: FaceRow[];
  /** Top overhang past the finished back (islands). */
  topBack?: number;
  /** A custom cushion on a bench seat, made by an upholsterer. */
  cushion?: Cushion;
  width: number;
  height: number;
  depth: number;
  rows: FaceRow[];
  centerStile: boolean;
  countertop: boolean;
  /** Finished (exposed) end panels. auto = exposed when nothing sits against that side. */
  leftEnd?: EndMode;
  rightEnd?: EndMode;
  /** Wall cabinets: box bottom flush with the bottom of the face frame instead of tucked behind the rail. */
  bottomFlush?: boolean;
  /** What the customer calls where it goes ("Fridge wall", "Window seat"); groups it on the proposal. Unset = its wall. */
  area?: string;
  /** Offered on top of the base price as part of this named option (e.g. "Additional cabinets"); the customer ticks it when signing. */
  option?: string;
  /** Notes for the drawings: for the customer, the shop, or both. */
  notes?: CabinetNote[];
  /** Floor cabinets: toe kick, baseboard wrap or a decorative skirt. */
  base?: CabinetBase;
  /** Open bookcase uppers: no case bottom; the sides stand on the countertop below. */
  noBottom?: boolean;
  /** Face frame bottom rail on a cabinet with no case bottom (left off unless turned on). */
  bottomRail?: boolean;
  /** Solid stock applied to the front edge of the adjustable shelves, in place of edgebanding. Top flush with the shelf. */
  shelfFront?: { height: number; thickness: number };
  /** End panel on an exposed end. default = the job's standard. */
  leftPanel?: PanelChoice;
  rightPanel?: PanelChoice;
  /**
   * A finished panel on the underside, in the door style: an upper over a door or a walk-through, where
   * you see its bottom from below. Inset flush with the bottom of the face frame, wall to frame.
   */
  bottomPanel?: boolean;
  /** Extra width on the outside stiles, used instead of fillers and scribed on site. */
  scribeLeft?: number;
  scribeRight?: number;
  /** One stile wider or narrower than the cabinet's standard stile width. */
  stileLeftWidth?: number;
  stileRightWidth?: number;
  /** Blind corner: the end that runs into the corner, and how far from that end the door opening starts. */
  blind?: { side: 'left' | 'right'; /** Covered by the cabinet on the other wall. */ dead: number; /** Extra stile width past the face frame stile, for the neighbour's doors and pulls (or an appliance). */ clearance: number };
  /** L-shaped corner cabinet spanning two walls. width runs along this wall, width2 along the other. */
  corner?: { side: 'left' | 'right'; width2: number; lazySusan: boolean };
  /** Any shop standard changed for just this cabinet. */
  overrides?: Partial<ShopSettings>;
  /** Placed as part of an assembly: which placement, and its column (model/assembly.ts). */
  asm?: import('./assembly').AsmTag;
  /** Sizes that stay put: arranging, fitting a run and resizing an assembly leave a locked one alone. */
  locks?: { width?: boolean; height?: boolean; depth?: boolean };
  /** How this case goes together, where it differs from the usual way. */
  build?: CaseBuild;
  /** End panels split into pieces that line up with the doors and openings on the front (tall cabinets). */
  splitEndPanels?: boolean;
  /** Its own paint color (an accent island or a bank of cabinets in another color); unset = the job's paint. */
  paint?: { hex: string; named?: { brand: string; code: string; name: string } };
  /** Leave Eagle's center rail off doors and panels over 50" (they aren't warranted without it). */
  noCenterRail?: boolean;
  /** Countertops: carry this top on across the open space to the next cabinet on the right (a desk or knee space). */
  topBridge?: boolean;
  /** Countertops: start a new piece here instead of joining the top of the cabinet to the left (a seam). */
  topSeam?: boolean;
  /** Solid wood tops: the species (default: the job's wood species). */
  topSpecies?: string;
  /** LED lighting built into this cabinet. */
  lighting?: import('./cabinetLighting').CabLightKind[];
  /** Top cut to a sloped ceiling that falls toward the wall: the case's height at the back (the height is the front's). */
  slopeTop?: { back: number };
  /** What sits on top of a base cabinet: stone (by others) or a solid wood top/bench seat built in the shop. */
  topKind?: 'stone' | 'wood' | 'paint';
  /** A solid wood top's edge profile (front, and the ends that overhang). Unset = eased. */
  topProfile?: import('./edgeProfiles').EdgeProfile;
  /** A paint-grade top's edging species (poplar or maple). */
  topEdge?: string;
  topThickness?: number;
  /** Wood top made from stock already at its finished thickness: glued up flat and sanded, not surfaced (no flattening allowance). */
  topAsBought?: boolean;
  /** Overhang past the door face, and past each end. */
  topFront?: number;
  topLeft?: number;
  topRight?: number;
  /** Anderson & McQuaid profile numbers. */
  crown?: string;
  lightRail?: string;
  baseMold?: string;
  /** How the crown is built up on top of the cabinet. */
  crownBuild?: CrownBuild;
  /**
   * A batten over the joint where this case meets the one to its right (two bookcases screwed
   * together): solid stock from the top of the base up into the sub-crown (or the case top).
   */
  seamCover?: {
    width: number; thickness: number;
    /** Both long edges moulded (one edge on a wall fillet). */
    profile?: 'ovolo' | 'ogee';
    /** Scribed fillets where this case stands off a room wall: the same strip, moulded on its inside edge only. */
    wallLeft?: boolean; wallRight?: boolean;
    /** Wall fillets are milled this wide, then scribed to the wall. Default: 1/2" over the strip's width. */
    wallStock?: number;
  };
  /**
   * The install gap to the next case on the right (bookcases set 1/4" apart and screwed through spacers):
   * the two are still one run, sharing the top, base, sub-crown and seam fillet. Default: touching.
   */
  installGap?: number;
  /** The back runs this far above the case top, to screw to the wall behind the crown. */
  backAbove?: number;
  /** Pilaster details (kind 'pilaster'). Its depth runs from the wall to the panel face. */
  pilaster?: PilasterSpec;
  /** Fireplace mantel / surround (kind 'mantel'): width is outside the legs, height the shelf top, depth wall to frieze. */
  mantel?: Partial<MantelSpec>;
  /** Floating shelf details (kind 'shelf'). Height is the shelf thickness. */
  floating?: FloatingShelfSpec;
}

export interface Cushion {
  /** Foam thickness. */
  thickness: number;
  /** Knife edge (two panels sewn at the edge) or boxed (a band around the sides, usually welted). */
  edge: 'knife' | 'boxed';
  /** Fabric, once picked; blank = owner's selection, to come. */
  fabric?: string;
  notes?: string;
  /** Who makes it: the local upholsterer (priced per sq ft) or an online cushion maker (its quote entered here). */
  source?: 'upholsterer' | 'online';
  /** The online maker's price for this cushion, as quoted on its site (before your markup). */
  price?: number;
}

/** Full-height pilaster between built-in sections: plywood sides, Eagle panels on the face, solid plinth and capital. */
/** How a face frame's rails join its stiles. stubTenon: tongue and groove, a 3/8" tongue on each rail end in a groove in the stile. */
export type FrameJoinery = 'pocket' | 'stubTenon' | 'domino' | 'lamello' | 'biscuit';

export interface PilasterSpec {
  /** Plinth block at the floor; the base moulding wraps it. */
  plinth: number;
  /** Capital block at the top, under the frieze and crown. */
  capital: number;
  /** Heights off the floor where the panel breaks with a solid band (e.g. at the base cabinet top). */
  breaks: number[];
  /** Height of each band at a break. */
  band: number;
  /** A moulding centered on each band, wrapping the pilaster's face and returning to the casework beside it. */
  bandMold?: string;
  /** How far the plinth, bands and capital stand proud of the panel face. */
  proud: number;
  /** shop = stiles and rails with the panel let into a rabbet from the back; eagle = panels ordered from Eagle. */
  face: 'shop' | 'eagle';
  stile: number;
  /** Top and bottom rails; rails at breaks use the band height. */
  rail: number;
  /** A taller top rail, when a moulding (a mantel's bed moulding, a cap) covers part of it. Unset = rail. */
  topRail?: number;
  panelThickness: number;
  /** Rabbet the panel sits in, each edge. */
  rabbet: number;
  /** A&M panel or bead moulding mitered around each panel on the front. */
  panelMold?: string;
  /** How its frame goes together; unset = the shop's face frame joinery. */
  joinery?: FrameJoinery;
  /** Stiles, rails, plinth and capital in this species; empty = the job's face frame stock. */
  species?: string;
  /** The room's baseboard and cap wrapped around the plinth: heights and thickness. */
  wrap?: { h: number; cap: number; t: number };
  /**
   * Stands on the room's baseboard, run straight through along the casework: the pilaster (its frame,
   * returns and box) starts this high, and in front of the baseboard a plinth block, as wide as the wrap,
   * gives the look of the base wrapping it; the base cap still wraps around. Unset: down to the floor.
   */
  seat?: number;
  /** With no plinth block: how high the base and cap applied over the face reach, so the panel frame starts above it. */
  foot?: number;
  /**
   * box: a plywood box (sides and nailers) behind the face. face: the face alone (stiles, rails and
   * panel) fastened to the cabinets beside it, with solid returns where it stands proud of them.
   * Unset = face when there's casework beside it, box when it stands alone.
   */
  build?: 'box' | 'face';
}

/** Floating shelf: 3/4" plywood top and bottom with a mitered solid face, open in the middle for the bracket. */
export interface FloatingShelfSpec {
  /**
   * floating (the default): hollow, mitered over a concealed bracket. cleat: a closet shelf, 3/4"
   * plywood with a solid nosing, on 1x2 cleats screwed to the walls behind it and at its ends.
   */
  support?: 'floating' | 'cleat';
  /** Cleat shelves: how tall the solid nosing is (it hangs below the plywood and stiffens it). Unset = 1-1/2". */
  nosing?: number;
  /**
   * Cleat shelves under a sloped ceiling: the end that runs up into the slope. It's cut to the slope's
   * angle and carried on a beveled cleat screwed up into the framing, instead of hanging free.
   */
  slopeEnd?: 'left' | 'right';
  /** Cleat shelves: a closet rod under it, in sockets on the walls (or the case) at its ends. */
  rod?: boolean;
  grade: 'paint' | 'stain';
  /** Solid face and end cap thickness. */
  face: number;
  /** Floating shelf brackets; empty = one per stud at 16" centers. */
  brackets?: number;
  /** Corbels or brackets under the shelf, showing (0 = none): a Next Day item code, or shop-made 3-1/2" × 7". */
  corbels?: number;
  corbelCode?: string;
  /** A corbel drawn in the part builder (a copy kept here); wins over corbelCode. */
  corbelPart?: import('./customParts').CustomPart;
}

/**
 * Crown built up on a wall or tall cabinet: an optional flat sub-crown (solid stock, face flush with
 * the doors), raised above the case on a plywood nailer if needed, with the crown and any extra
 * mouldings stacked down its face.
 */
export interface CrownBuild {
  /** Height of the flat sub-crown; 0 = none, crown goes straight on the face frame. */
  subCrown: number;
  /** How far the build rises above the cabinet top, on a 3/4" plywood nailer. */
  rise: number;
  /** How far the crown's top sits below the top of the build. */
  drop: number;
  /** More A&M profiles stacked under the crown, top to bottom (bed mould, bead, ...). */
  extra: string[];
}

/** Beadboard or other paneling applied to a wall, like a backsplash above a mudroom bench. */
export interface WallPanel {
  id: string;
  name: string;
  wall: WallId;
  offset: number;
  width: number;
  /** Bottom edge, off the floor. */
  bottom: number;
  height: number;
  /** Nantucket Beadboard product id from the catalog (Standard Bead, V-Bead, a strip product…). */
  profile: string;
  thickness?: number;
  material: 'MDF' | 'MRI' | 'MRX' | 'PVC';
  /** Older projects only; the product decides sheet or strip now. */
  format?: 'sheet' | 'strip';
  /** Bead spacing on center. */
  spacing?: number;
  /** Solid wood cap or ledge along the top. */
  cap: boolean;
  capHeight: number;
  capDepth: number;
  /** Anderson & McQuaid profile for the cap; a plain solid wood ledge when unset. */
  capProfile?: string;
}

export type EndMode = 'auto' | 'exposed' | 'hidden';
/** flush = applied, front flush with the door face; reveal = applied, held back from the door face; inset = front flush with the face frame. */
export type PanelMode = 'none' | 'flush' | 'reveal' | 'inset';
export type PanelChoice = 'default' | PanelMode;

/** The shop's construction standards. Every cabinet is built from these. */
export interface ShopSettings {
  /** Nominal case thickness, used for all cut-size math (3/4"). */
  boxThickness: number;
  /** What the plywood really measures (a heavy 11/16"). Only affects the drawing and the real overhang. */
  boxActualThickness: number;
  backThickness: number;
  /** Width of the rabbet the back sits in, measured from the back edge of the sides. */
  backRabbetWidth: number;
  /** Depth of every dado and rabbet. */
  dadoDepth: number;
  /** How far the box bottom sits below the top of the face frame bottom rail. */
  bottomReveal: number;
  ffThickness: number;
  stileWidth: number;
  topRailWidth: number;
  /**
   * Wall and tall cases under a tall top rail (over 2": the case stops below it and the rail is the
   * nailer for the detail above): how far the rail's lower edge laps below the underside of the case top.
   * Under a normal top rail the case top is flush with the top of the rail instead, so the crown
   * nailer fastens to it (CS-637).
   */
  topRailLap: number;
  /** How face frames (and pilaster frames) go together. Unset = pocket screws. */
  ffJoinery?: FrameJoinery;
  bottomRailWidth: number;
  midRailWidth: number;
  /** Baseboard-wrapped cabinets stand this far off the floor (room to level), the bottom rail running down to it as the baseboard's nailer. Unset = 1/2". */
  baseboardGap: number;
  /** Planned overhang of the face frame past each case side, on top of what thin plywood gives. */
  ffOverhang: number;
  toeKickHeight: number;
  toeKickDepth: number;
  stretcherWidth: number;
  hangingRails: boolean;
  nailerWidth: number;
  doorStyleId: string;
  doorMaterial: string;
  doorStile: number;
  /** Eagle center panel code for doors and end panels, e.g. MDF-07. */
  centerPanel: string;
  /** Eagle center panel code for drawer fronts. */
  frontPanel: string;
  outsideEdge: import('./eagle').OutsideEdge;
  hingeType: import('./eagle').HingeType;
  drawerFronts: 'match' | 'slab';
  doorThickness: number;
  doorMount: 'overlay' | 'inset';
  doorOverlay: number;
  /** Gap between a pair of doors, and between fronts that share a mid rail or center stile. */
  doorGap: number;
  /** Reveal around inset doors and between inset pairs. */
  insetReveal: number;
  drawerSlide: string;
  /** Blum Tandem rear mounting brackets, two per drawer: on overlay jobs only, always or never. */
  tandemRearBrackets: 'overlay' | 'always' | 'never';
  drawerSide: number;
  drawerWidthDeduction: number;
  drawerHeightDeduction: number;
  drawerRearClearance: number;
  /**
   * Where a countertop's overhang is measured from (CS-616): 'face' = the face of the fronts below (overlay
   * fronts stand proud by their thickness, inset ones are flush with the face frame); 'door' = a door's
   * thickness in front of the case whatever the fronts, as jobs were drawn before (inset tops 3/4" deeper).
   * Written once when a job is first opened (normalize); a job whose price had gone out keeps 'door'.
   */
  topFace?: 'face' | 'door';
  /** Furniture drawers (shop standard; a piece can choose its own): Blum Tandem (the version by side thickness, 563H or 563F) or side mount. */
  furnitureSlide?: 'tandem' | 'sidemount';
  /** Furniture drawer box side thickness (shop standard): 1/2", 5/8" (563H) or 3/4" (563F, shop-made boxes). */
  furnitureDrawerSide?: 0.5 | 0.625 | 0.75;
  /** Finished toe kick skin, applied at install. The case is built back by its thickness. */
  toeKickSkin: number;
  endPanel: PanelMode;
  endPanelReveal: number;
  endPanelThickness: number;
  /** Added to the cut width of extended stiles so there's wood to scribe. */
  scribeAllowance: number;
  /** Default extra blind stile width on blind corners, past the face frame stile. */
  blindClearance: number;
  /** Solid wood species for face frames, tops, seats and caps. */
  woodSpecies: string;
  /**
   * Plywood for the cases (sides, tops, bottoms, shelves, backs), e.g. "Prefinished birch", "Red oak".
   * Unset on older jobs: their sheets are just "3/4\" plywood".
   */
  plywood?: string;
  /**
   * How the cases are built: face frame (the shop's standard) or frameless, with banded case
   * edges, a fixed shelf where a mid rail would be and full-overlay fronts. Unset = face frame.
   */
  construction?: 'faceframe' | 'frameless';
  /** Paint grade (the shop's usual) or stain grade: clear-finished species, so every joint, nail hole and veneer match shows. */
  finish?: 'paint' | 'stain';
  /** Closet rod: 1 5/16" round, wood or metal, in rod sockets. */
  closetRod?: 'wood' | 'metal';
  /** Rod center below the shelf (or case top) over it. */
  rodDrop?: number;
  /** Plywood for exposed case sides and toe kick skins when it differs from the cases; empty = the same. */
  exposedPlywood?: string;
  /** Häfele adjustable shelf lighting machining for the job (groove and channel sizes, drop edge, article numbers). */
  hafele?: Partial<import('./cabinetLighting').HafeleSpec>;
  /**
   * Knobs and pulls as drawn. The customer supplies them and we install them: knobs on doors and
   * pulls on drawers (unset), knobs everywhere, pulls everywhere, or integrated finger pulls routed
   * into the doors and drawer fronts (no hardware at all).
   */
  pulls?: 'standard' | 'knobs' | 'bars' | 'finger';
  /** Length of a finger pull grip; 0 = the full width of the front. Unset = 6". */
  fingerPullLength?: number;
  /** The hardware's color in the 3D view and renderings. Unset = satin nickel. */
  pullFinish?: 'nickel' | 'black' | 'brass' | 'bronze' | 'polished-nickel' | 'chrome' | 'stainless' | 'satin-brass' | 'polished-brass' | 'unlacquered-brass' | 'copper';
  /** Species for Anderson & McQuaid mouldings, as they list it (Maple, Poplar…). */
  moldSpecies: string;
  /** Extra moulding for miters and defects. 0.15 = 15%. */
  moldWaste: number;
  /** Sales tax the shop pays on materials it buys (customers aren't charged tax). 0.0625 = 6.25%. */
  purchaseTax: number;
  counterThickness: number;
  counterOverhang: number;
  shelfSetback: number;
  shelfClearance: number;
}

export interface Finishes {
  paint: string;
  /** Stain color on stain-grade work; unset = the species' natural tone. */
  stain?: string;
  box: string;
  counter: string;
  wood: string;
  /** Room walls. */
  wall?: string;
  /** Room trim: casing, baseboard, crown. */
  trim?: string;
  /** The ceiling. */
  ceiling?: string;
  /** Named paint colors picked for the cabinets, walls and trim (Benjamin Moore), by finish. */
  named?: Partial<Record<'paint' | 'wall' | 'trim', { brand: string; code: string; name: string }>>;
  /** Sheen proposed for painted cabinetry. */
  paintSheen?: string;
  /** Stain grade's clear topcoat, as it shows in photographs (unset: satin). */
  topcoat?: import('./renderLook').Topcoat;
  /** What the stone top is and how it's finished, for the 3D (its color is counter). */
  stone?: import('./surfaces').StoneLook;
}

/** A door, window or cased opening cut into a wall. Offset and sill are to the rough opening's edge, like a cabinet. */
export interface Opening {
  id: string;
  name: string;
  /** open = a gap in the wall with no trim: the room carries on past it (a hall, another room). */
  kind: 'door' | 'window' | 'cased' | 'open';
  wall: WallId;
  offset: number;
  width: number;
  height: number;
  /** Off the floor; 0 for doors and cased openings. */
  sill: number;
  trim: OpeningTrim;
  /** Doors: the Reeb design hung in it, which side the hinges are on (facing it from inside this room), how many leaves, and which way it swings (into this room unless out). */
  door?: { design?: string; hinge: 'left' | 'right'; leaves: 1 | 2; prehung: boolean; swing?: 'in' | 'out' };
  /** Made from a site scan: which properties are estimates, the scan's, assumed or since entered (CS-660). */
  provenance?: import('./openingProvenance').OpeningProvenance;
}

/** Casing on the room side of an opening: a profiled casing, or flat stock with a back band and header cap. */
export interface OpeningTrim {
  /** A&M casing profile. Leave empty to use flat stock. */
  casing?: string;
  /** Flat casing width when there's no profile; 0 = no casing. */
  flat: number;
  backBand?: string;
  headCap?: string;
  /** Windows: stool across the sill and apron under it. */
  stool?: string;
  apron?: string;
}

/** Mouldings run around the room, broken at cabinets and door casings. */
export interface RoomTrim {
  crown?: string;
  base?: string;
  /** A cap moulding on top of the base (a flat baseboard with a base cap). */
  baseCap?: string;
  chairRail?: string;
  /** Top of the chair rail off the floor. */
  chairHeight: number;
  walls: WallId[];
}

/** One wall's own finish: paint color, an accent treatment, and trim different from the rest of the room. */
export type WallAccent = 'wainscot' | 'beadboard' | 'shiplap' | 'slats' | 'boardBatten';
export interface WallFinish {
  color?: string;
  accent?: WallAccent;
  /** How high the accent runs off the floor; unset = the usual for it (full height for shiplap and slats). */
  accentHeight?: number;
  accentColor?: string;
  /** Trim on this wall, in place of the room's: a profile, or null for none. Unset = the room's. */
  crown?: string | null;
  base?: string | null;
  chairRail?: string | null;
}

export interface Floor {
  kind: 'hardwood' | 'tile' | 'vinyl' | 'carpet' | 'concrete';
  color: string;
  /** Plank width or tile size. */
  size: number;
}

export interface Room {
  width: number;
  depth: number;
  /** The flat ceiling's height (the top of any slopes). */
  height: number;
  /** Sloped ceiling at a wall: knee height and pitch (an attic closet, a hip ceiling). */
  slopes?: Partial<Record<WallId, import('./ceiling').CeilingSlope>>;
}

export interface Project {
  /** The file's schema version (see schema.ts). */
  version: number;
  /** The design's own permanent id, given the first time it's opened (the job's key when it has no Dropbox folder). */
  projectId?: string;
  /** The estimate as it stood when the job was sold, kept for comparing at the end (model/ledger.ts). */
  estimate?: import('./ledger').Estimate;
  /** Sales and production status set by hand (model/dashboard.ts); unset, they follow the job's records. */
  salesStatus?: import('./dashboard').SalesStatus;
  execStatus?: import('./dashboard').ExecStatus;
  /** What happened on the job, oldest first (model/dashboard.ts). */
  activity?: import('./dashboard').Activity[];
  /** Decisions the client has to make (model/decisions.ts). */
  decisions?: import('./decisions').Decision[];
  name: string;
  /** How the customer's proposal describes the work: plain (no sizes, the default) or full, cabinet by cabinet with sizes. */
  proposalDetail?: 'plain' | 'full';
  /** List cabinets built alike once on the proposal ("B1, B2 and B3 (3 alike): …"), across walls too. */
  proposalCombine?: boolean;
  /** On the purchase agreement: when work is expected to start ("Week of March 8, 2027", "Early spring"), and how long it runs ("3 to 4 weeks"). */
  /** TVs hung on the walls (shown in 3D and the elevations, not priced). */
  tvs?: import('./tv').WallTV[];
  proposalStart?: string;
  proposalDuration?: string;
  /** The title the client sees on the proposal ("Smith Living Room Proposal"); unset = made from the client's last name. */
  proposalTitle?: string;
  room: Room;
  settings: ShopSettings;
  finishes: Finishes;
  cabinets: Cabinet[];
  panels?: WallPanel[];
  cutlist?: import('./cutlist').CutlistData;
  faceFrame?: Partial<import('./faceframe').FaceFrameStock>;
  quote?: Partial<import('./quote').QuoteSettings>;
  release?: Partial<import('./release').ReleaseState>;
  /** Assemblies placed in this job, by placement: their rules, so they can be resized (model/assembly.ts). */
  assemblies?: Record<string, import('./assembly').Assembly>;
  /** This design's job on the shop clock. */
  shopJobId?: string;
  openings?: Opening[];
  roomTrim?: RoomTrim;
  /** Each wall's own paint, accent and trim. */
  wallFinishes?: Partial<Record<WallId, WallFinish>>;
  /** How the room is lit in 3D. */
  lights?: Partial<import('./lighting').RoomLights>;
  /** Price per board foot for solid stock in species other than the face frame stock, by species. */
  speciesPrices?: Record<string, number>;
  /** Doors and room trim are drawn for the design; these put them in the quote and orders on jobs that include them. */
  scope?: { doors?: boolean; roomTrim?: boolean };
  floor?: Floor;
  /** $ per lineal foot for this job by profile number, where there's no list price (Brosco) or a quoted one. */
  moldPrices?: Record<string, number>;
  /** Brosco profiles bought from Next Day: the Next Day item each is bought as (Brosco num → Next Day num). */
  moldSource?: Record<string, string>;
  /** $ per sheet for this job by sheet material ("3/4\" red oak plywood"), for plywood without a shop price. */
  sheetPrices?: Record<string, number>;
  /** Eagle's quoted totals for this job by request (doors & panels, drawer fronts, drawer boxes), used in place of the estimate. */
  eagleQuotes?: Partial<Record<'doors' | 'fronts' | 'boxes', number>>;
  /**
   * Drawings of profiles milled to match, by their custom:... number: a name and the outline as
   * installed (inches, back against the wall at u = 0, v up), traced from a sample or knife drawing.
   */
  profiles?: Record<string, { name?: string; pts: [number, number][]; /** Drawn in the part builder: hours to grind knives and set up, once per job. */ setupHours?: number }>;
  /** $ per door for this job by Reeb design and size, e.g. "PR8730 2/8x6/8 prehung". */
  doorPrices?: Record<string, number>;
  /** Up or down from Reeb's catalog prices, e.g. your dealer's discount. -0.1 = 10% off. */
  doorAdjust?: number;
  /** Photo-based renderings for selling the job. */
  render?: Partial<import('./rendering').RenderState>;
  /** Presenting to the customer: the plan (what to show), and what was presented, when and how (for the sales record). */
  presentation?: import('./presentation').PresentationPlan;
  /** Design alternatives the owner has cleared for the client to see (the rest stay internal). With one design, it's cleared. */
  clientAlts?: string[];
  presentations?: import('./presentation').PresentationLog[];
  /** The client page's timeline milestones, care and warranty notes (sent with update_project_info). */
  showroom?: { milestones?: { label: string; date?: string; done?: boolean }[]; care?: string; warranty?: string };
  /** The customer, and their folder in Dropbox. */
  client?: Partial<import('./client').ClientInfo>;
  dropbox?: import('./client').DropboxLink;
  /** This job's page on the client portal: its id there and what it last said. */
  portal?: {
    jobId: string; url?: string; status?: import('../portal').JobStatus; checkedAt?: number;
    /** Each published version: the design's fingerprint as it went out, and any missing prices you published with. */
    published?: Record<string, { at: number; fingerprint: string; missingAck?: { at: number; labels: string[] }; altId?: string; altName?: string; /** The payment schedule as published (labels and shares of the total): what they sign for. */ schedule?: { label: string; pct: number }[]; /** The cost estimate as it went out (CS-624), the comparison's baseline until signing. */ estimate?: import('./ledger').Estimate }>;
    /** Each drawing set sent for review, by its version on the portal: the design's fingerprint as it went out. */
    drawingsSent?: Record<string, { at: number; fingerprint: string; altId?: string; altName?: string }>;
  };
  /** A returning client: the design (drawings and 3D) can go on their page as a draft before there's a price. */
  designFirst?: boolean;
  /**
   * What the client can try on their 3D page (door styles by id, Benjamin Moore paint numbers, hardware
   * finishes). Their picks come back to you as a note to approve; nothing changes until you apply them.
   */
  clientChoices?: { doors?: string[]; paints?: string[]; hardware?: string[] };
  /** W9: which exchange location (property, floor, room IDs from the mobile exchange's registry) each room is; see exchange.ts. */
  exchange?: import('./exchange').ExchangeBinding;
  /** The other rooms of a multi-room job (the one on screen lives in the fields above); see rooms.ts. */
  rooms?: import('./rooms').RoomTab[];
  /** Design alternatives not on screen (model/alternatives.ts); the one on screen is the project's own fields. */
  alts?: import('./alternatives').AltTab[];
  /** Revisions issued across every room's drawings at once (model/revisions.ts). */
  drawingIssues?: import('./revisions').DrawingIssue[];
  altId?: string;
  altName?: string;
  altIndex?: number;
  /** The room on screen: its id, name and where its tab sits among the others. */
  roomId?: string;
  roomName?: string;
  roomIndex?: number;
  /** Drawing sets: paper, revision, cover picture, notes. */
  drawings?: Partial<import('../drawings/sheets').DrawingSettings>;
  /** Sections and details for the drawing sets. */
  details?: import('../drawings/details').Detail[];
  /** What the job sold for: contract lines, options chosen, allowances, payment schedule. */
  contract?: import('./contract').Contract;
  /** Free-standing furniture on the job (dining tables for now). */
  furniture?: Partial<import('./furniture').DiningTable>[];
  /** Beds: platform or frame, headboard, drawers (see bed.ts). */
  beds?: Partial<import('./bed').Bed>[];
  /** Case furniture: nightstands, dressers, chests, sideboards, media consoles. */
  cases?: Partial<import('./casePiece').CasePiece>[];
  /** A coffered ceiling over the room. */
  ceiling?: Partial<import('./coffer').CofferCeiling>;
  /** A rolling library ladder on a rail across the bookcases. */
  ladder?: Partial<import('./ladder').RollingLadder>;
  /** Cabinet lighting for the job: color, switching, driver location and your prices. */
  cabLighting?: Partial<import('./cabinetLighting').LightingJob>;
}

export type MaterialKey = 'box' | 'back' | 'toeSkin' | 'faceframe' | 'door' | 'drawerBox' | 'counter' | 'solidWood' | 'hardware' | 'upholstery' | 'wall';

export type PartRole =
  | 'side' | 'bottom' | 'top' | 'stretcher' | 'back' | 'nailer' | 'toekick' | 'shelf'
  | 'stile' | 'rail' | 'door' | 'drawerFront' | 'drawerBox' | 'endPanel' | 'counter' | 'woodTop' | 'paintTop' | 'divider' | 'trim' | 'rod' | 'cushion';

export interface CabinetNote { id: string; text: string; for: 'both' | 'customer' | 'shop' }

export interface CabinetBase {
  style: 'kick' | 'baseboard' | 'arch';
  /** Baseboard or skirt height off the floor, not counting a cap moulding on top. */
  height: number;
  /** A custom base cap milled to match the room's (not an A&M profile): its height. 0 = none. */
  cap?: number;
  /** Decorative base: cut into a wide face frame rail, or an applied skirt board. */
  build: 'faceframe' | 'applied';
  shape: 'bracket' | 'arch' | 'straight';
  /** Height of the cutout. */
  rise: number;
  /** Foot width at each end, from the outside of the face frame (or end). */
  foot: number;
  /** Toe kick: a separate ladder base under the run (the cases have no toe notch and sit on it), built and leveled once. */
  separate?: boolean;
  /**
   * Separate toe kick base on 2x4 sleepers: 2x4s laid flat and screwed down first (through carpet that stays), the
   * ladder built 2" shorter on top of them (1-1/2" of 2x4, 1/2" of shims, since the carpet crushes under the 2x4s) and shimmed to the case height measured on site.
   */
  sleepers?: boolean;
  /** Baseboard wrap: the cases sit on a leveled platform this high (built and leveled once for the run), instead of each being shimmed. */
  platform?: number;
  /**
   * Baseboard: the platform is a separate base under the whole run, built in sections; the cases and face
   * frames sit on it and the baseboard goes on its front. Set back from the wall (to shim it) by setBack.
   */
  runBase?: boolean;
  /** How many sections the separate base is built in (unset: as few as fit a sheet's 96"). */
  sections?: number;
  /** How far the separate base stands off the wall, to shim it (unset: 1/2"). */
  setBack?: number;
}

/** A flat piece with a shaped edge (an arched skirt or rail): its outline, extruded through its thickness. */
export interface CutShape {
  /** Runs along x (across the front) or z (an end, its thickness toward +x). */
  along: 'x' | 'z';
  min: [number, number, number];
  thickness: number;
  /** Outline in the piece's own (along, up) coordinates. */
  outline: [number, number][];
}


export interface VisualBox {
  min: [number, number, number];
  size: [number, number, number];
  /** Recessed shaker panels render a touch darker. */
  shade?: number;
}

/** A single physical part. length runs with the grain. */
export interface Part {
  name: string;
  role: PartRole;
  material: MaterialKey;
  /** Sheet goods other than the job's case and back plywood, e.g. 1/4" MDF or stain-grade plywood. */
  sheet?: string;
  /** How it's finished, when that isn't what its material suggests (painted MDF panels, stained shelf plywood). */
  look?: 'paint' | 'wood' | 'wall';
  /** Solid stock in a different species from the job's face frame stock (poplar pilasters on a maple job). */
  species?: string;
  length: number;
  width: number;
  thickness: number;
  note?: string;
  /** Shelves: false when a solid front is applied instead of edgebanding. */
  banded?: boolean;
  /** false for anything not cut in the shop (bought doors, drawer boxes, countertops). */
  cut: boolean;
  /** Ordered from Eagle. Sizes are finished W × H (× D for drawer boxes). */
  order?: { item: 'door' | 'drawerFront' | 'drawerBox' | 'endPanel'; w: number; h: number; d?: number; spec: string; /** 5-piece rail and stile widths; absent on slabs. */ rail?: number; stile?: number; /** Eagle's center rail (over 50" tall) or center stile (over 50" wide). */ centerRail?: boolean; centerStile?: boolean };
  /** Geometry in cabinet-local inches: x = left→right, y = up, z = wall→front. */
  boxes: VisualBox[];
  shapes?: CutShape[];
  /** The 3D view draws only the shapes (a profiled top); the boxes stay for the drawings and layout. */
  shapesOnly?: boolean;
}
