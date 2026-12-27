import { useShop, saveCabinet } from '../shop/shop';
import { askConfirm } from './Confirm';
import { inches, partSize, type CustomPart } from '../model/customParts';
import { useEffect, useState } from 'react';
import { cofferOf, perimOf } from '../model/coffer';
import { combine, combineAll, stackedPairs, upperOn } from '../model/onePiece';
import { freeStanding, useStore } from '../store';
import { useNav, isOpenIn } from '../three/navigation';
import type { CabinetNote, Cabinet, CaseBuild, FrameJoinery, CrownBuild, EndMode, FaceRow, PanelChoice, PanelMode, ShopSettings, WallId } from '../model/types';
import { CabinetFinishSection } from './CabinetFinish';
import { SlopeFit } from './SlopeFit';
import { CasePlywoodField } from './CasePlywood';
import { takesLightRail } from '../model/moldings';
import { rowOpenings, buildParts, closetRod, isOpenRow, joineryLabel, PAINT_TOP, topThick, crownFit, crownLayout, crownRoom, layoutRows, noCrownBuild, panelOn, subCrownOnTop, solidTopOf } from '../model/parts';
import { defaultPilaster, pilasterOf, pilasterSections } from '../model/pilaster';
import { bracketCount, bracketGap, bracketLength, bracketProduct, finishedEnds, floatingOf, shelfPly } from '../model/floatingShelf';
import { topRun } from '../model/layout';
import { topBelow, evenRun, facesFrom, fillSpan, footprint, gapBeside, placeOn, resolveEnds, runOf, shiftInRoom, wallLength, wallNames, wallOrder } from '../model/layout';
import { panelLabel } from '../model/eagle';
import { nextName, uid } from '../model/defaults';
import { fmt } from '../units';
import { Field, LengthInput, Section } from './fields';
import { edgeProfiles, type EdgeProfile } from '../model/edgeProfiles';
import { OrderList, PartsTable } from './PartsTable';
import { OverridesSection } from './Overrides';
import { AssemblyResize, DetachButton } from './GroupTools';
import { MoldSlot } from './ProfilePicker';
import { ModelField } from './ModelField';
import { friezeHeight, shelfFor, fuelLabel, hearthRequired, legWidth, mantelClearances, mantelCodeBasis, mantelOf, needsManualChart, usesListing, usesMasonryRules, widthFor, type Fuel, type MantelSpec } from '../model/mantel';
import { applianceKinds, appliancePresets, newAppliance, openingFor, placedAppliances, type Appliance, type ApplianceKind } from '../model/appliances';
import { cabinetCallouts } from '../drawings/notes';
import { archBuilds, archShapes, baseLayout, baseOf, baseStyles, cutOutline, defaultBase, floorStanding } from '../model/cabinetBase';
import { catalog, mountShape, profileLabel, profileByNum } from '../model/moldings';
import { lumberNames } from '../model/pricebook';
import { corbelByCode, corbelCatalog, corbelLabel } from '../model/corbels';
import { cabinetFixtures, cabLightLabel, hafeleFit, type CabLightKind } from '../model/cabinetLighting';

export const kindLabel = { base: 'Base cabinet', wall: 'Wall cabinet', tall: 'Tall cabinet', pilaster: 'Pilaster', shelf: 'Floating shelf', mantel: 'Fireplace mantel' };
const rowTypes: { v: FaceRow['type']; label: string }[] = [
  { v: 'drawer', label: 'Drawer' },
  { v: 'doors', label: 'Doors' },
  { v: 'falseFront', label: 'False front' },
  { v: 'open', label: 'Open' },
  { v: 'hang', label: 'Hanging (rod)' },
  { v: 'shoes', label: 'Shoe shelves' },
  { v: 'appliance', label: 'Appliance' },
];

/** The editor's tabs for a cabinet, by what kind it is. */
export type InspectorTab = 'size' | 'fronts' | 'build' | 'top' | 'proposal' | 'parts';
export function inspectorTabs(cab: Cabinet): { id: InspectorTab; label: string }[] {
  const cased = cab.kind === 'base' || cab.kind === 'wall' || cab.kind === 'tall';
  return [
    { id: 'size', label: 'Size & placement' },
    { id: 'fronts', label: cab.kind === 'pilaster' ? 'Pilaster' : cab.kind === 'shelf' ? 'Shelf' : cab.kind === 'mantel' ? 'Mantel' : cab.corner ? 'Corner' : 'Openings' },
    ...(cased || cab.kind === 'pilaster' ? [{ id: 'build' as const, label: 'How it’s built' }] : []),
    ...(cab.kind !== 'shelf' ? [{ id: 'top' as const, label: cab.kind === 'base' ? 'Top, base & mouldings' : floorStanding(cab) ? 'Base & mouldings' : 'Mouldings' }] : []),
    { id: 'proposal', label: 'Proposal, notes & drawings' },
    { id: 'parts', label: 'Cut parts' },
  ];
}

/**
 * A cabinet's settings. In the sidebar (no tab) just the everyday ones: size, placement and the
 * openings. The full editor (double-click) shows one tab at a time; 'all' shows everything.
 */
/** Mouldings that suit a face frame rail or a pilaster band: panel and chair rail profiles. */
const railMoldOptions = catalog.filter((p) => (p.category === 'Panel' || p.category === 'Chair Rail') && p.w <= 4).sort((a, b) => a.w - b.w);

export function Inspector({ cab, issues, tab, bare }: { cab: Cabinet; issues: string[]; tab?: InspectorTab | 'all'; /** One section of the docked inspector (W4): no name, issues or actions, which it shows once itself. */ bare?: boolean }) {
  const full = tab !== undefined;
  const show = (t: InspectorTab, quick = false) => tab === 'all' || tab === t || (!full && quick);
  // Parts detail stays tucked away until asked for; remembered for this browser
  const [showParts, setShowParts] = useState(() => { try { return localStorage.getItem('cabinet-studio.showParts') === '1'; } catch { return false; } });
  const toggleParts = (v: boolean) => { setShowParts(v); try { localStorage.setItem('cabinet-studio.showParts', v ? '1' : '0'); } catch { /* storage blocked */ } };
  const update = useStore((s) => s.updateCabinet);
  const settings = useStore((s) => s.project.settings);
  const room = useStore((s) => s.project.room);
  const all = useStore((s) => s.project.cabinets);
  const ends = resolveEnds(room, all, cab);
  const set = (patch: Partial<Cabinet>) => update(cab.id, patch);
  const setRow = (id: string, patch: Partial<FaceRow>) => set({ rows: cab.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const { rows: layout, leftover } = layoutRows(cab, settings);
  // Each opening's clear size and the fronts that cover it (like Chief's cabinet dialog)
  const openings = rowOpenings(cab, settings, buildParts(cab, settings, ends));
  const [shrunk, setShrunk] = useState(0);
  const free = freeStanding(cab) && !cab.corner;
  const cased = cab.kind === 'base' || cab.kind === 'wall' || cab.kind === 'tall';
  useEffect(() => setShrunk(0), [cab.id]);

  return (
    <div className={bare ? 'inspector bare' : 'inspector'}>
      {!bare && <div className="insp-head">
        <input
          id="cab-name"
          className="name-input"
          aria-label="Cabinet name"
          value={cab.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <span className="kind">{kindLabel[cab.kind]}</span>
      </div>}
      {!bare && issues.length > 0 && (
        <ul className="issues">
          {issues.map((m) => <li key={m}>{m}</li>)}
        </ul>
      )}

      {show('size', true) && <Section title="Size">
        <div className="grid3">
          <Field label="Width" htmlFor="cab-w"><LengthInput id="cab-w" value={cab.width} min={6} disabled={!!cab.asm?.locked} title={cab.asm?.locked ? 'Part of a locked assembly: change its overall width below, or detach it' : undefined} onChange={(v) => set({ width: v! })} /></Field>
          <Field label="Height" htmlFor="cab-h"><LengthInput id="cab-h" value={cab.height} min={6} onChange={(v) => set({ height: v! })} /></Field>
          <Field label="Depth" htmlFor="cab-d"><LengthInput id="cab-d" value={cab.depth} min={4} onChange={(v) => set({ depth: v! })} /></Field>
        </div>
        <div className="checks lock-row">{(['width', 'height', 'depth'] as const).map((d) => (
          <label key={d} className="lock-toggle"><input type="checkbox" checked={!!cab.locks?.[d]} onChange={(e) => { const locks = { ...cab.locks, [d]: e.target.checked || undefined }; set({ locks: Object.values(locks).some(Boolean) ? locks : undefined }); }} /> Lock {d}</label>
        ))}</div>
        <FitButtons cab={cab} />
        <SlopeFit cab={cab} set={set} />
      </Section>}
      {show('size', true) && cab.asm && <><AssemblyResize inst={cab.asm.inst} /><div className="order-actions"><DetachButton cabId={cab.id} /></div></>}

      {show('size', true) && cab.kind !== 'pilaster' && cab.kind !== 'mantel' && cab.kind !== 'shelf' && <CabinetFinishSection cabs={[cab]} />}
      {show('proposal') && <Section title="On the proposal">
        <div className="grid2">
          <Field label="Area" htmlFor="cab-area">
            <input id="cab-area" list="area-names" value={cab.area ?? ''} placeholder={cab.island ? 'Island' : wallNames[cab.wall]} onChange={(e) => set({ area: e.target.value || undefined })} />
          </Field>
          <Field label="Offered as an option" htmlFor="cab-option">
            <input id="cab-option" list="option-names" value={cab.option ?? ''} placeholder="No: in the base price" onChange={(e) => set({ option: e.target.value || undefined })} />
          </Field>
        </div>
        <datalist id="area-names">{[...new Set(all.map((c) => c.area).filter(Boolean))].map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id="option-names">{[...new Set(all.map((c) => c.option).filter(Boolean))].map((n) => <option key={n} value={n} />)}</datalist>
        {(cab.area || cab.option) && (
          <div className="order-actions">
            {cab.area && <button className="mini" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.wall === cab.wall && !c.island ? { ...c, area: cab.area } : c)) }))}>Same area for the whole {wallNames[cab.wall].toLowerCase()}</button>}
          </div>
        )}
        <p className="hint">{cab.option ? `Part of “${cab.option}”: priced on its own and added only if the customer ticks it when signing. Give other cabinets the same name to offer them together.` : 'The customer’s proposal groups the work by area, in plain words. Name an option (like “Additional cabinets”) to offer this cabinet as an add-on.'}</p>
      </Section>}

      {show('size', true) && <Section title="Placement">
        {free ? (() => {
          // Standing out in the room: placed by where it is in the plan, the way you'd tape it
          const f = footprint(room, cab);
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
          return (
            <>
              <div className="grid3">
                <Field label="Faces" htmlFor="cab-faces">
                  <select id="cab-faces" value={cab.wall} onChange={(e) => set(placeOn(room, cab, e.target.value as WallId, cx, cz))}>
                    {wallOrder.map((w) => <option key={w} value={w}>{facesFrom[w]}</option>)}
                  </select>
                </Field>
                <Field label="From left wall" htmlFor="cab-px"><LengthInput id="cab-px" value={Math.round(f.x0 * 16) / 16} min={-1000} onChange={(v) => v != null && set(shiftInRoom(cab, v - f.x0, 0))} /></Field>
                <Field label="From back wall" htmlFor="cab-pz"><LengthInput id="cab-pz" value={Math.round(f.z0 * 16) / 16} min={-1000} onChange={(v) => v != null && set(shiftInRoom(cab, 0, v - f.z0))} /></Field>
              </div>
              <div className="grid3">
                <Field label="Off floor" htmlFor="cab-elev"><LengthInput id="cab-elev" value={cab.elevation} onChange={(v) => set({ elevation: v! })} /></Field>
                <span className="hint" style={{ gridColumn: 'span 2', alignSelf: 'end' }}>Measured in the plan to its nearest corner: {fmt(f.x1 - f.x0)} across × {fmt(f.z1 - f.z0)} deep.</span>
              </div>
              <details className="supplies">
                <summary>Measured along the wall it hangs off</summary>
                <div className="grid3">
                  <Field label="Hangs off" htmlFor="cab-wall"><select id="cab-wall" value={cab.wall} onChange={(e) => set({ wall: e.target.value as WallId })}>{wallOrder.map((w) => <option key={w} value={w}>{wallNames[w]}</option>)}</select></Field>
                  <Field label="Along it" htmlFor="cab-off"><LengthInput id="cab-off" value={cab.offset} min={-1000} onChange={(v) => set({ offset: v! })} /></Field>
                  <Field label="Off it" htmlFor="cab-inset"><LengthInput id="cab-inset" value={cab.wallInset ?? 0} onChange={(v) => set({ wallInset: v || undefined })} /></Field>
                </div>
              </details>
            </>
          );
        })() : (
        <div className="grid3">
          <Field label="Wall" htmlFor="cab-wall">
            <select id="cab-wall" value={cab.wall} onChange={(e) => set({ wall: e.target.value as WallId })}>
              {wallOrder.map((w) => <option key={w} value={w}>{wallNames[w].replace(' wall', '')}</option>)}
            </select>
          </Field>
          <Field label="From left" htmlFor="cab-off"><LengthInput id="cab-off" value={cab.offset} min={-1000} onChange={(v) => set({ offset: v! })} /></Field>
          <Field label="Off floor" htmlFor="cab-elev"><LengthInput id="cab-elev" value={cab.elevation} onChange={(v) => set({ elevation: v! })} /></Field>
        </div>
        )}
        {(() => {
          // Sitting on the top below it: offer to set it right on the surface
          const b = topBelow(all, cab, settings);
          if (!b || Math.abs(b.top - cab.elevation) < 1 / 32) return b ? <p className="hint">Sits on the top of {b.cab.name}, its surface {fmt(b.top)} off the floor.</p> : null;
          return <p className="warn">The top of {b.cab.name} is {fmt(b.top)} off the floor ({fmt(b.cab.height)} cabinet + {fmt(b.top - b.cab.elevation - b.cab.height)} top), so this sits {fmt(Math.abs(cab.elevation - b.top))} {cab.elevation > b.top ? 'above' : 'into'} it. <button className="mini" onClick={() => set({ elevation: b.top })}>Sit it on the top ({fmt(b.top)})</button></p>;
        })()}
        {(cab.kind === 'base' || cab.kind === 'tall') && !cab.corner && (
          <div className="grid3">
            {!free ? <Field label="Off the wall" htmlFor="cab-inset"><LengthInput id="cab-inset" value={cab.wallInset ?? 0} onChange={(v) => set({ wallInset: v || undefined })} /></Field> : <span />}
            {cab.kind === 'base' && (
              <label className="check-inline" style={{ gridColumn: 'span 2', alignSelf: 'end' }}>
                <input type="checkbox" checked={!!cab.island} onChange={(e) => set(e.target.checked
                  ? { island: true, base: cab.base ?? { ...defaultBase, style: 'baseboard' }, topBack: cab.topBack ?? cab.topFront ?? 1, wallInset: cab.wallInset || Math.max(0, Math.round(((cab.wall === 'back' || cab.wall === 'front' ? room.depth : room.width) - cab.depth) / 2)) }
                  : { island: undefined, topBack: undefined })} /> Freestanding island, back finished
              </label>
            )}
          </div>
        )}
        {cab.island && (
          <label className="check-inline">
            <input type="checkbox" checked={cab.islandSides === 2} onChange={(e) => set(e.target.checked
              ? { islandSides: 2, wallInset: (cab.wallInset ?? 0) + cab.depth }
              : { islandSides: undefined, backRows: undefined, wallInset: Math.max(0, (cab.wallInset ?? 0) - cab.depth) })} /> Drawers on both sides (a second case back to back, same openings)
          </label>
        )}
        {(() => {
          // A cabinet standing off its wall belongs with the run it stands against
          const f = footprint(room, cab);
          const against = !freeStanding(cab) ? cab.wall : f.z0 < 0.5 ? 'back' : f.z1 > room.depth - 0.5 ? 'front' : f.x0 < 0.5 ? 'left' : f.x1 > room.width - 0.5 ? 'right' : null;
          return against && !cab.island && <div className="order-actions"><button className="mini" onClick={() => useStore.getState().selectWall(against)}>Pick everything on the {wallNames[against].toLowerCase()} to move it together</button></div>;
        })()}
        <p className="hint">{cab.island
          ? cab.islandSides === 2
            ? `Island, fronts both ways: ${fmt(2 * cab.depth)} deep over the two cases, the seam between them ${fmt(cab.wallInset ?? 0)} off the ${wallNames[cab.wall].toLowerCase()}. The far side mirrors these openings; the base wraps all four sides and the top runs over both.`
            : `Island: back ${fmt(cab.wallInset ?? 0)} off the ${wallNames[cab.wall].toLowerCase()}, facing away from it. The back gets a panel in the door style, the base (baseboard, or a toe kick under Base below) wraps all four sides, and the top overhangs all four sides.`
          : 'Drag the cabinet in the 3D, Plan or Elevation view to slide it along the wall. It snaps to neighbors and wall ends. Shift- or ⌘-click others to pick several and move them together.'}</p>
      </Section>}

      {show('fronts') && (cab.blind || cab.corner) && <CornerSection cab={cab} set={set} />}
      {show('fronts') && cab.kind === 'pilaster' && <PilasterSection cab={cab} set={set} />}
      {show('fronts') && cab.kind === 'shelf' && <FloatingShelfSection cab={cab} set={set} />}
      {show('fronts') && cab.kind === 'mantel' && <MantelSection cab={cab} set={set} />}
      {show('build') && <OnePiece cab={cab} />}
      {show('build') && cased && <AssemblySection cab={cab} set={set} />}
      {show('build') && cased && <LightingSection cab={cab} set={set} />}
      {show('fronts', true) && !cab.corner && cab.kind !== 'pilaster' && cab.kind !== 'shelf' && cab.kind !== 'mantel' && (
      <>
      <Section
        title="Face frame openings"
        aside={
          <button className="mini" onClick={() => set({ rows: [...cab.rows, { id: uid('row'), type: 'doors', height: null, doors: 1, shelves: 1 }] })}>
            Add row
          </button>
        }
      >
        <p className="hint">Top to bottom. Leave height blank to split the remaining space. Two open rows one over the other get a fixed shelf on the rail between them: a solid divider across the bookcase (say, a line of cubbies over a TV). Open rows can also take vertical dividers.</p>
        <ol className="rows">
          {cab.rows.map((r, i) => (
            <li key={r.id} className="row-ed">
              <select id={`row-type-${r.id}`} aria-label="Opening type" value={r.type} onChange={(e) => {
                const type = e.target.value as FaceRow['type'];
                // A new appliance row starts as a microwave, its opening sized to fit
                if (type === 'appliance' && !r.appliance) { const a = newAppliance('microwave'); setRow(r.id, { type, appliance: a, height: openingFor(a), shelves: 0 }); }
                else setRow(r.id, { type });
              }}>
                {rowTypes.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
              </select>
              <LengthInput id={`row-h-${r.id}`} value={r.height} allowAuto placeholder={`auto ${fmt(layout[i]?.height ?? 0)}`} onChange={(v) => setRow(r.id, { height: v })} />
              <label className="lock-toggle" title="Matching rows across cabinets and resizing leave a locked row's height alone"><input type="checkbox" checked={!!r.locked} onChange={(e) => setRow(r.id, { locked: e.target.checked || undefined, ...(e.target.checked && r.height == null ? { height: layout[i]?.height ?? null } : {}) })} /> Lock</label>
              {r.type === 'doors' ? (
                <select id={`row-doors-${r.id}`} aria-label="Door count" value={r.lift ? 'lift' : r.doors} onChange={(e) => setRow(r.id, e.target.value === 'lift' ? { doors: 1, lift: true } : { doors: Number(e.target.value) as 1 | 2, lift: undefined })}>
                  <option value={1}>1 door</option>
                  <option value={2}>2 doors</option>
                  <option value="lift">Lift-up door</option>
                </select>
              ) : r.type === 'hang' || r.type === 'shoes' ? (
                <select id={`row-doors-${r.id}`} aria-label="Open or behind doors" value={r.covered ? r.doors : 0} onChange={(e) => {
                  const n = Number(e.target.value);
                  setRow(r.id, n ? { covered: true, doors: n as 1 | 2 } : { covered: undefined });
                }}>
                  <option value={0}>Open</option>
                  <option value={1}>1 door</option>
                  <option value={2}>2 doors</option>
                </select>
              ) : <span />}
              {r.type === 'hang' ? (
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <LengthInput id={`row-rod-${r.id}`} value={r.rodDrop ?? null} allowAuto placeholder={fmt(settings.rodDrop ?? closetRod.drop)} onChange={(v) => setRow(r.id, { rodDrop: v ?? undefined })} />
                  <label className="check-inline" title="Double hang in this one opening: a second rod halfway down, no shelf between"><input type="checkbox" checked={r.rods === 2} onChange={(e) => setRow(r.id, { rods: e.target.checked ? 2 : undefined })} /> 2 rods</label>
                </span>
              ) : r.type === 'shoes' ? (
                <select id={`row-sh-${r.id}`} aria-label="Shoe shelves" value={r.shelves} onChange={(e) => setRow(r.id, { shelves: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{n} shel{n === 1 ? 'f' : 'ves'}</option>)}
                </select>
              ) : r.type === 'doors' || r.type === 'open' ? (
                <select id={`row-sh-${r.id}`} aria-label="Shelves" value={r.shelves} onChange={(e) => setRow(r.id, { shelves: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} shelf{n === 1 ? '' : 'ves'}{r.dividers ? ' each' : ''}</option>)}
                </select>
              ) : <span />}
              <button
                className="icon-btn"
                aria-label="Remove row"
                title="Remove row"
                disabled={cab.rows.length <= 1}
                onClick={() => set({ rows: cab.rows.filter((x) => x.id !== r.id) })}
              >×</button>
              {openings[i] && (
                <div className="row-open">
                  Opening {fmt(openings[i].w)} W × {fmt(openings[i].h)} H{openings[i].n > 1 ? ` (${openings[i].n}${r.type === 'open' ? ' cubbies' : ', each side of the center stile'})` : ''}
                  {openings[i].fronts.map((f) => <span key={`${f.kind}${f.w}${f.h}`}> · {f.n > 1 ? `${f.n} ` : ''}{f.kind.toLowerCase()}{f.n > 1 ? 's' : ''} {fmt(f.w)} × {fmt(f.h)}</span>)}
                </div>
              )}
              {r.type === 'open' && (
                <div className="row-ledge">
                  <span>Vertical dividers</span>
                  <select id={`row-div-${r.id}`} aria-label="Vertical dividers" value={r.dividers ?? 0} onChange={(e) => setRow(r.id, { dividers: Number(e.target.value) || undefined })}>
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n ? `${n} (${n + 1} cubbies)` : 'None'}</option>)}
                  </select>
                </div>
              )}
              {(r.type === 'open' || r.type === 'doors') && r.shelves > 0 && cab.build?.shelves !== 'fixed' && (
                <div className="row-ledge">
                  <label><input type="checkbox" checked={!!r.fixedShelves} onChange={(e) => setRow(r.id, { fixedShelves: e.target.checked || undefined })} /> Shelves fixed in dados (horizontal dividers)</label>
                </div>
              )}
              {i > 0 && (
                <div className="row-ledge">
                  <label><input type="checkbox" checked={!!r.ledge} onChange={(e) => setRow(r.id, { ledge: e.target.checked ? { thickness: 1, overhang: 0.5 } : undefined })} /> Ledge on the rail above</label>
                  {r.ledge && (
                    <>
                      <span>thick</span><LengthInput id={`row-lt-${r.id}`} value={r.ledge.thickness} onChange={(v) => v != null && setRow(r.id, { ledge: { ...r.ledge!, thickness: v } })} />
                      <span>proud</span><LengthInput id={`row-lo-${r.id}`} value={r.ledge.overhang} onChange={(v) => v != null && setRow(r.id, { ledge: { ...r.ledge!, overhang: v } })} />
                    </>
                  )}
                </div>
              )}
              {r.type === 'appliance' && r.appliance && (
                <ApplianceEditor a={r.appliance} openingH={layout[i]?.height ?? 0} problems={placedAppliances(cab, settings).find((x) => x.row?.id === r.id)?.problems ?? []}
                  onChange={(a, h) => setRow(r.id, { appliance: a, ...(h != null ? { height: h } : {}) })} />
              )}
            </li>
          ))}
        </ol>
        {cab.rows.some((r) => r.type === 'shoes') && (
          <div className="hint">
            {cab.rows.filter((r) => r.type === 'shoes').map((r) => {
              const lay = layout[cab.rows.indexOf(r)];
              return (
                <label key={r.id} className="check-inline">
                  <input type="checkbox" checked={!r.flatShoes} onChange={(e) => setRow(r.id, { flatShoes: !e.target.checked || undefined })} /> Slanted shoe shelves, {fmt((lay?.height ?? 0) / Math.max(1, r.shelves))} apart{r.flatShoes ? ' (flat)' : ''}
                </label>
              );
            })}
            <span> About 7" apart suits flats and sneakers, 9" slanted; boots want 14" or more.</span>
          </div>
        )}
        {cab.rows.some((r) => r.type === 'hang') && (
          <p className="hint">Hanging: the last box is the rod’s center below the shelf over it (blank = Shop standards). Each rod’s height off the floor and clear hang are in its parts note.</p>
        )}
        {full && <FrameWidths cab={cab} settings={settings} set={set} setRow={setRow} />}
        {leftover < -0.01 && <p className="warn">Openings are {fmt(-leftover)} taller than the face frame allows.</p>}
        {leftover > 0.01 && <p className="warn">{fmt(leftover)} of face frame is unused. Make one row auto.</p>}
        {full && <div className="checks">
          <label><input id="cab-cstile" type="checkbox" checked={cab.centerStile} onChange={(e) => set({ centerStile: e.target.checked })} /> Center stile between pairs of doors</label>
        </div>}
        {full && cab.rows.some((r) => (r.type === 'open' || r.type === 'doors') && r.shelves > 0) && (
          <div className="checks">
            <label><input id="cab-sfront" type="checkbox" checked={!!cab.shelfFront} onChange={(e) => set({ shelfFront: e.target.checked ? { height: 1.5, thickness: 0.75 } : undefined })} /> Applied solid shelf fronts (wider than the plywood)</label>
            {cab.shelfFront && (
              <div className="grid3">
                <Field label="Front height" htmlFor="sf-h"><LengthInput id="sf-h" value={cab.shelfFront.height} onChange={(v) => set({ shelfFront: { ...cab.shelfFront!, height: v ?? 1.5 } })} /></Field>
                <Field label="Thickness" htmlFor="sf-t"><LengthInput id="sf-t" value={cab.shelfFront.thickness} onChange={(v) => set({ shelfFront: { ...cab.shelfFront!, thickness: v ?? 0.75 } })} /></Field>
              </div>
            )}
          </div>
        )}
      </Section>
      {show('top') && floorStanding(cab) && <BaseSection cab={cab} set={set} />}
      {show('top') && cab.corner && cab.kind === 'base' && <Section title="Base"><p className="hint">L-shaped corner cabinets keep a recessed toe kick for now; a baseboard wrap or decorative base isn’t built for them yet.</p></Section>}

      </>
      )}
      {show('top') && cab.kind === 'base' && !cab.corner && (
        <Section title="Top">
          <div className="grid3">
            <Field label="Top" htmlFor="cab-topkind">
              <select id="cab-topkind" value={cab.countertop ? cab.topKind ?? 'stone' : 'none'} onChange={(e) => {
                const v = e.target.value as 'stone' | 'wood' | 'paint' | 'none';
                if (v === 'none') return set({ countertop: false });
                // A paint-grade top is thinner (3/4" ply) and its edging laps the top rail: keep the
                // finished top where it was by raising the case, and make the top rail taller by the lap
                const was = cab.countertop ? topThick(cab, settings.counterThickness) : 0;
                const next = { ...cab, countertop: true, topKind: v };
                const now = topThick(next, settings.counterThickness);
                const lap = PAINT_TOP.edgeH - PAINT_TOP.ply;
                const rail = cab.overrides?.topRailWidth ?? settings.topRailWidth;
                const toPaint = v === 'paint' && cab.topKind !== 'paint', fromPaint = v !== 'paint' && cab.topKind === 'paint' && cab.countertop;
                set({
                  countertop: true, topKind: v,
                  ...(cab.countertop && Math.abs(was - now) > 1e-3 ? { height: cab.height + was - now } : {}),
                  ...(toPaint ? { overrides: { ...cab.overrides, topRailWidth: rail + lap } } : fromPaint ? { overrides: { ...cab.overrides, topRailWidth: rail - lap } } : {}),
                });
              }}>
                <option value="stone">Stone / by others</option>
                <option value="wood">Solid wood (shop built)</option>
                <option value="paint">Paint grade: 3/4" ply, solid edging</option>
                <option value="none">None</option>
              </select>
            </Field>
            {cab.countertop && cab.topKind === 'paint' && (
              <Field label="Edging" htmlFor="cab-topedge" hint={'3/4" × 1 1/4"'}>
                <select id="cab-topedge" value={cab.topEdge ?? 'Poplar'} onChange={(e) => set({ topEdge: e.target.value })}>
                  {lumberNames().map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
            )}
            {cab.countertop && cab.topKind === 'wood' && (
              <Field label="Wood species" htmlFor="cab-topsp" hint="Priced from A&M">
                <select id="cab-topsp" value={cab.topSpecies ?? settings.woodSpecies} onChange={(e) => set({ topSpecies: e.target.value === settings.woodSpecies ? undefined : e.target.value })}>
                  {[...new Set([settings.woodSpecies, ...lumberNames()])].map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
            )}
            {cab.countertop && cab.topKind === 'wood' && (
              <Field label="Edge profile" htmlFor="cab-topprof">
                <select id="cab-topprof" value={cab.topProfile ?? 'eased'} onChange={(e) => set({ topProfile: e.target.value === 'eased' ? undefined : e.target.value as EdgeProfile })}>
                  {edgeProfiles.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                </select>
              </Field>
            )}
            {cab.countertop && <p className="hint" style={{ gridColumn: '1 / -1' }}>Top {fmt(topThick(cab, settings.counterThickness))} thick{cab.topKind === 'paint' ? ' (3/4" plywood; the edging drops below it in front)' : cab.topThickness == null && cab.topKind === 'wood' ? ' (the usual for a wood top; change it below)' : ''}: its surface is {fmt(cab.elevation + cab.height + topThick(cab, settings.counterThickness))} off the floor.</p>}
            {cab.countertop && cab.topKind !== 'paint' && (
              <Field label="Thickness" htmlFor="cab-topt">
                <LengthInput id="cab-topt" value={cab.topThickness ?? null} allowAuto placeholder={fmt(cab.topKind === 'wood' ? 1.25 : settings.counterThickness)} onChange={(v) => set({ topThickness: v ?? undefined })} />
              </Field>
            )}
            {cab.countertop && (
              <Field label="Front overhang" htmlFor="cab-topf" hint="Past door face">
                <LengthInput id="cab-topf" value={cab.topFront ?? null} allowAuto placeholder={fmt(settings.counterOverhang)} onChange={(v) => set({ topFront: v ?? undefined })} />
              </Field>
            )}
            {cab.countertop && (
              <Field label="Left overhang" htmlFor="cab-topl">
                <LengthInput id="cab-topl" value={cab.topLeft ?? null} allowAuto placeholder="0&quot;" onChange={(v) => set({ topLeft: v ?? undefined })} />
              </Field>
            )}
            {cab.countertop && (
              <Field label="Right overhang" htmlFor="cab-topr">
                <LengthInput id="cab-topr" value={cab.topRight ?? null} allowAuto placeholder="0&quot;" onChange={(v) => set({ topRight: v ?? undefined })} />
              </Field>
            )}
            {cab.countertop && cab.island && (
              <Field label="Back overhang" htmlFor="cab-topb" hint="Past the back panel">
                <LengthInput id="cab-topb" value={cab.topBack ?? null} allowAuto placeholder={fmt(cab.topFront ?? settings.counterOverhang)} onChange={(v) => set({ topBack: v ?? undefined })} />
              </Field>
            )}
          </div>
          {cab.topKind === 'wood' && cab.countertop && <p className="hint">Solid wood tops and bench seats go on the Solid wood list with board feet to buy, priced from A&M’s list for the species.</p>}
          {cab.countertop && <TopRunNote cab={cab} set={set} />}
          {cab.topKind === 'paint' && cab.countertop && <p className="hint">3/4" paint-grade plywood on the sheet cut list; the 3/4" × 1 1/4" edging (front and exposed ends) on the Solid wood list. The edging drops 1/2" over the top rail, so the case and its top rail are 1/2" taller than with a 1 1/4" wood top; switching tops adjusts both.</p>}
          {cab.countertop && (
            <div style={{ marginTop: 8 }}>
              <label className="check-inline"><input id="cab-cushion" type="checkbox" checked={!!cab.cushion} onChange={(e) => set({ cushion: e.target.checked ? { thickness: 3, edge: 'boxed' } : undefined })} /> Custom seat cushion on top</label>
              {cab.cushion && (
                <>
                  <div className="grid3">
                    <Field label="Foam" htmlFor="cab-cu-t">
                      <select id="cab-cu-t" value={cab.cushion.thickness} onChange={(e) => set({ cushion: { ...cab.cushion!, thickness: Number(e.target.value) } })}>
                        {[1.5, 2, 3, 4].map((t) => <option key={t} value={t}>{fmt(t)}</option>)}
                      </select>
                    </Field>
                    <Field label="Edge" htmlFor="cab-cu-e">
                      <select id="cab-cu-e" value={cab.cushion.edge} onChange={(e) => set({ cushion: { ...cab.cushion!, edge: e.target.value as 'knife' | 'boxed' } })}>
                        <option value="boxed">Boxed, welted</option>
                        <option value="knife">Knife edge</option>
                      </select>
                    </Field>
                    <Field label="Fabric" htmlFor="cab-cu-f"><input id="cab-cu-f" value={cab.cushion.fabric ?? ''} placeholder="To be selected" onChange={(e) => set({ cushion: { ...cab.cushion!, fabric: e.target.value || undefined } })} /></Field>
                  </div>
                  <div className="grid3">
                    <Field label="Made by" htmlFor="cab-cu-s">
                      <select id="cab-cu-s" value={cab.cushion.source ?? 'upholsterer'} onChange={(e) => set({ cushion: { ...cab.cushion!, source: e.target.value as 'upholsterer' | 'online' } })}>
                        <option value="upholsterer">Local upholsterer</option>
                        <option value="online">Online cushion maker</option>
                      </select>
                    </Field>
                    {cab.cushion.source === 'online' && <Field label="Their price ($)" htmlFor="cab-cu-p"><input id="cab-cu-p" inputMode="decimal" value={cab.cushion.price || ''} placeholder="From their site" onChange={(e) => set({ cushion: { ...cab.cushion!, price: parseFloat(e.target.value) || undefined } })} /></Field>}
                  </div>
                  <Field label={cab.cushion.source === 'online' ? 'Notes for the order' : 'Notes for the upholsterer'} htmlFor="cab-cu-n"><input id="cab-cu-n" value={cab.cushion.notes ?? ''} placeholder="Ties, zipper cover, back cushions…" onChange={(e) => set({ cushion: { ...cab.cushion!, notes: e.target.value || undefined } })} /></Field>
                  {(() => {
                    const cu = buildParts(cab, settings, ends).find((x) => x.role === 'cushion');
                    return cab.cushion.source === 'online' && cu
                      ? <p className="hint">Enter on the maker’s site: rectangle, {fmt(cu.length)} wide × {fmt(cu.width)} deep × {fmt(cab.cushion.thickness)} thick, {cab.cushion.edge === 'boxed' ? 'boxed edge with welt (piping)' : 'knife edge'}, zipper cover; then put their price here. Measure the built seat before ordering.</p>
                      : <p className="hint">Sized to the seat; seat height with the cushion {fmt(cab.elevation + cab.height + (cab.topThickness ?? 1.25) + cab.cushion.thickness)}. Priced per sq ft under Quote → Prices to fill in.</p>;
                  })()}
                </>
              )}
            </div>
          )}
        </Section>
      )}

      {cab.kind !== 'shelf' && (
      <>
      {show('top') && <Section title="Mouldings (Anderson & McQuaid)">
        {(['crown', 'lightRail', 'baseMold'] as const)
          .filter((k) => (k === 'crown' ? cab.kind !== 'base' : k === 'lightRail' ? takesLightRail(cab) : cab.kind !== 'wall'))
          .filter((k) => cab.kind !== 'pilaster' || k !== 'lightRail')
          .map((k) => (
            <MoldSlot
              key={k}
              kind={k}
              label={cab.kind === 'mantel' ? (k === 'crown' ? 'Bed moulding under the shelf' : 'Base around the plinths') : undefined}
              num={cab[k]}
              species={settings.moldSpecies}
              maxHeight={k === 'crown' && cab.kind !== 'mantel' ? crownRoom(cab, settings, room.height) : undefined}
              onChange={(n) => {
                if (k !== 'crown' || cab.kind === 'mantel') return set({ [k]: n });
                // A crown too tall for the space shortens the cabinet so its top meets the ceiling
                const fit = crownFit({ ...cab, crown: n }, settings, room.height);
                const cut = fit && fit.over > 1e-3 ? Math.ceil(fit.over * 16) / 16 : 0;
                set(cut ? { crown: n, height: cab.height - cut } : { crown: n });
                setShrunk(cut);
              }}
              extra={cab[k] && (
                <button className="mini" title={`Use on every ${cab.kind} cabinet on this wall`} onClick={() =>
                  useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => {
                    if (c.wall !== cab.wall || c.kind !== cab.kind) return c;
                    const next = { ...c, [k]: cab[k], ...(k === 'crown' ? { crownBuild: cab.crownBuild } : {}) };
                    // Same rule as picking it: shorten any cabinet the crown would push past the ceiling
                    const f = k === 'crown' ? crownFit(next, p.settings, p.room.height) : null;
                    return f && f.over > 1e-3 ? { ...next, height: next.height - Math.ceil(f.over * 16) / 16 } : next;
                  }) }))
                }>Whole wall</button>
              )}
            />
          ))}
        {(cab.kind === 'wall' || cab.kind === 'tall' || cab.kind === 'pilaster') && (
          <div className="order-actions"><button className="mini" title="Pick every cabinet and pilaster within 4&quot; of the ceiling, then choose one crown for all" onClick={() => useStore.getState().selectCeiling()}>Crown everything that reaches the ceiling…</button></div>
        )}
        {shrunk > 0 && <p className="hint">Shortened {cab.name} {fmt(shrunk)} to {fmt(cab.height)} so the crown meets the ceiling. Undo puts it back.</p>}
        {cab.kind !== 'base' && cab.kind !== 'mantel' && <CrownBuildEditor cab={cab} set={set} species={settings.moldSpecies} />}
        {cab.kind !== 'mantel' && cab.kind !== 'pilaster' && !ends.right && (
          <div className="seam-edit">
            <label className="check-inline"><input type="checkbox" checked={!!cab.seamCover} onChange={(e) => set({ seamCover: e.target.checked ? { width: 1.75, thickness: 0.5 } : undefined })} /> Seam batten where it meets the next cabinet on the right</label>
            {cab.seamCover && (
              <div className="grid3">
                <Field label="Width" htmlFor="seam-w"><LengthInput id="seam-w" value={cab.seamCover.width} min={0.5} onChange={(v) => v && set({ seamCover: { ...cab.seamCover!, width: v } })} /></Field>
                <Field label="Thickness" htmlFor="seam-t"><LengthInput id="seam-t" value={cab.seamCover.thickness} min={0.125} onChange={(v) => v && set({ seamCover: { ...cab.seamCover!, thickness: v } })} /></Field>
                <div className="field"><button className="mini" title="Every cabinet of this kind on this wall that meets another on its right (uppers stay uppers, bases stay bases)" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.wall === cab.wall && c.kind === cab.kind && !resolveEnds(p.room, p.cabinets, c).right ? { ...c, seamCover: cab.seamCover } : c)) }))}>Every {cab.kind === 'wall' ? 'upper' : cab.kind === 'base' ? 'base' : cab.kind} seam on this wall</button></div>
              </div>
            )}
            <p className="hint">Solid stock centered on the joint, this cabinet’s height only: from {cab.kind === 'wall' ? 'its bottom' : 'the top of its base'} up {cab.crownBuild?.subCrown ? 'into the sub-crown' : 'to its top (add a sub-crown under Crown build to die it into one)'}.</p>
          </div>
        )}
        <p className="hint">Runs across the face and returns to the wall on exposed ends. Lineal footage and cost are in Shop › Orders.</p>
      </Section>}

      {show('build') && cab.kind !== 'mantel' && <OverridesSection cabs={[cab]} settings={settings} />}
      </>
      )}

      {show('build') && cab.kind !== 'pilaster' && cab.kind !== 'shelf' && cab.kind !== 'mantel' && (
      <>
      <Section title="Ends, panels & scribes">
        <div className="ends">
          {(['left', 'right'] as const).map((side) => {
            const endKey = side === 'left' ? 'leftEnd' : 'rightEnd';
            const panelKey = side === 'left' ? 'leftPanel' : 'rightPanel';
            const scribeKey = side === 'left' ? 'scribeLeft' : 'scribeRight';
            const mode = cab[endKey] ?? 'auto';
            const gap = gapBeside(room, all, cab, side, settings);
            const scribe = cab[scribeKey] ?? 0;
            const closeGap = () => {
              if (gap == null) return;
              set({ [scribeKey]: scribe + gap, width: cab.width + gap, ...(side === 'left' ? { offset: cab.offset - gap } : {}) });
            };
            return (
              <div key={side} className="end-col">
                <Field label={side === 'left' ? 'Left end' : 'Right end'} htmlFor={`cab-${endKey}`}>
                  <select id={`cab-${endKey}`} value={mode} onChange={(e) => set({ [endKey]: e.target.value as EndMode })}>
                    <option value="auto">Auto ({ends[side] ? 'exposed' : 'hidden'})</option>
                    <option value="exposed">Exposed</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </Field>
                {ends[side] && !cab.corner && (
                  <Field label="End panel" htmlFor={`cab-${panelKey}`}>
                    <select id={`cab-${panelKey}`} value={cab[panelKey] ?? 'default'} onChange={(e) => set({ [panelKey]: e.target.value as PanelChoice })}>
                      <option value="default">Job standard ({panelLabel[settings.endPanel]})</option>
                      {(Object.keys(panelLabel) as PanelMode[]).map((m) => <option key={m} value={m}>{panelLabel[m]}</option>)}
                    </select>
                  </Field>
                )}
                {!cab.corner && <Field label="Stile extension" htmlFor={`cab-${scribeKey}`}>
                  <LengthInput id={`cab-${scribeKey}`} value={scribe} onChange={(v) => {
                    const d = v! - scribe;
                    set({ [scribeKey]: v!, width: cab.width + d, ...(side === 'left' ? { offset: cab.offset - d } : {}) });
                  }} />
                </Field>}
                {gap != null && !cab.corner && (
                  <button className="mini" onClick={closeGap}>Extend stile to close {fmt(gap)} gap</button>
                )}
              </div>
            );
          })}
        </div>
        {cab.kind !== 'base' && (
          <label className="check-inline"><input id="cab-bottomPanel" type="checkbox" checked={!!cab.bottomPanel} onChange={(e) => set({ bottomPanel: e.target.checked || undefined })} /> Panel on the underside, in the door style (over a door or a walk-through, where the bottom shows)</label>
        )}
        <p className="hint">Extending a stile widens the face frame to fill a gap. The case keeps its size, and the cut list adds {fmt(settings.scribeAllowance)} to scribe on site.</p>
      </Section>
      </>
      )}

      {show('proposal') && <NotesSection cab={cab} set={set} />}

      {!full && !bare && <button className="mini parts-toggle" onClick={() => useStore.getState().edit({ kind: 'cabinet', id: cab.id })}>All details, how it’s built, mouldings…</button>}
      {!full && !bare && <p className="hint">Or double-click it in the 3D, plan or elevation view.</p>}
      {(tab === 'all' && showParts) || tab === 'parts' ? (
        <>
          <Section title="Cut parts">
            <PartsTable cabinets={[cab]} compact />
          </Section>

          <Section title="Order from Eagle">
            <OrderList cabinets={[cab]} compact />
          </Section>
        </>
      ) : null}
      {tab === 'all' && <button id="toggle-parts" className="mini parts-toggle" aria-expanded={showParts} onClick={() => toggleParts(!showParts)}>{showParts ? 'Hide' : 'Show'} cut parts & Eagle order</button>}

      {!bare && <CabinetActions cab={cab} />}
    </div>
  );
}

/** A cabinet's own actions: duplicate, hide, open doors, delete, save to My cabinets. Shown once, under its settings. */
export function CabinetActions({ cab }: { cab: Cabinet }) {
  const remove = useStore((s) => s.removeCabinet);
  const duplicate = useStore((s) => s.duplicateCabinet);
  return (
    <>
      <div className="insp-actions">
        <button onClick={() => duplicate(cab.id)}>Duplicate</button>
        <button title="Hide it in the design view to see past it; Show hidden brings it back" onClick={() => { useNav.getState().hide(cab.id); useStore.getState().select(null); useStore.getState().edit(null); }}>Hide in view</button>
        <OpenButton id={cab.id} />
        <button className="danger" onClick={() => remove(cab.id)}>Delete</button>
      </div>
      <SaveToMine cab={cab} />
    </>
  );
}

/** How the case goes together: top, bottom, back, shelves and fasteners, for this cabinet. */
/** Whether this cabinet's top is one piece with its neighbours', and a way to put a seam here. */
function TopRunNote({ cab, set }: { cab: Cabinet; set: (p: Partial<Cabinet>) => void }) {
  const cabinets = useStore((s) => s.project.cabinets);
  const run = topRun(cabinets, cab);
  const left = cabinets.find((o) => o.wall === cab.wall && o.kind === 'base' && o.countertop && Math.abs(o.offset + o.width - cab.offset) < 1 / 16);
  return (
    <div style={{ marginTop: 6 }}>
      {run && <p className="hint">One-piece top across {run.map((c) => c.name).join(', ')} ({fmt(run[run.length - 1].offset + run[run.length - 1].width - run[0].offset)}), built on {run[0].name}.</p>}
      {(left || cab.topSeam) && <label className="check-inline"><input type="checkbox" checked={!!cab.topSeam} onChange={(e) => set({ topSeam: e.target.checked || undefined })} /> Seam here: start a separate top at this cabinet</label>}
      {(() => {
        // The next cabinet to the right with a top at the same height, past an open space
        const end = cab.offset + cab.width;
        const next = cabinets.filter((o) => o.wall === cab.wall && o.kind === 'base' && o.countertop && !o.island && o.offset > end + 1 / 16 && Math.abs(o.elevation + o.height - cab.elevation - cab.height) < 1 / 16).sort((a, b) => a.offset - b.offset)[0];
        if (!next && !cab.topBridge) return null;
        return <label className="check-inline" style={{ display: 'block' }}><input type="checkbox" checked={!!cab.topBridge} onChange={(e) => set({ topBridge: e.target.checked || undefined })} /> Top runs over the open space to {next ? `${next.name} (${fmt(next.offset - end)} desk / knee space)` : 'the next cabinet'}</label>;
      })()}
    </div>
  );
}

/** LED lighting built into this cabinet; parts, prices and the electrician's sheet are in Shop › Orders. */
function LightingSection({ cab, set }: { cab: Cabinet; set: (p: Partial<Cabinet>) => void }) {
  const project = useStore((s) => s.project);
  const open = cab.rows.some((r) => isOpenRow(r.type, r.covered));
  const kinds = (Object.keys(cabLightLabel) as CabLightKind[]).filter((k) => (k === 'under' ? cab.kind === 'wall' : k === 'topAccent' ? cab.kind !== 'base' : open));
  if (!kinds.length) return null;
  const on = cab.lighting ?? [];
  const toggle = (k: CabLightKind) => {
    const next = on.includes(k) ? on.filter((x) => x !== k) : [...on, k];
    set({ lighting: next.length ? next : undefined });
  };
  const fx = cabinetFixtures(cab, project);
  const fit = on.includes('shelves') ? hafeleFit(cab, project) : [];
  return (
    <Section title="Lighting">
      {kinds.map((k) => (
        <label key={k} className="check-inline" style={{ display: "flex", gap: 6, margin: "4px 0" }}><input type="checkbox" checked={on.includes(k)} onChange={() => toggle(k)} /> {cabLightLabel[k]}</label>
      ))}
      {fx.length > 0 && <p className="hint">{fx.map((f) => (f.length ? `${f.count} × ${fmt(f.length)} strip` : `${f.count} puck${f.count > 1 ? 's' : ''}`)).join(', ')} · about {Math.round(fx.reduce((t, f) => t + f.watts, 0))} W. Parts, prices and the electrician’s sheet are in Shop › Orders.</p>}
      {on.includes('shelves') && <p className="hint">Each adjustable shelf in the open sections gets a solid drop edge with the LED groove behind it, and the case sides get the bus bar channels: on the cut list and shop drawings. Tick the strip in the top of each section too for a fixed light there. Groove sizes, intensity and article numbers are in Shop › Orders.</p>}
      {fit.map((f, i) => (
        <p key={i} className={f.stock ? 'hint' : 'warn'}>
          Shelves {fmt(f.length)} long: {f.stock ? `a stock ${f.bar}" Häfele bar.` : f.bar ? `custom bars, or make this cabinet ${fmt(f.widthFor!)} wide for stock ${f.bar}" bars.` : 'custom bars.'}
          {!f.stock && f.widthFor != null && <> <button onClick={() => set({ width: f.widthFor! })}>Make it {fmt(f.widthFor!)} wide</button></>}
        </p>
      ))}
      {on.includes('topAccent') && !fx.some((f) => f.kind === 'topAccent') && <p className="warn">No accent uplight: less than 6" from the top of this cabinet to the ceiling.</p>}
      {on.includes('stile') && <p className="hint">Vertical strips light every shelf wherever adjustable shelves end up. Strips under a shelf front only suit fixed shelves.</p>}
    </Section>
  );
}

function AssemblySection({ cab, set }: { cab: Cabinet; set: (p: Partial<Cabinet>) => void }) {
  const settings = useStore((s) => s.project.settings);
  const room = useStore((s) => s.project.room);
  const all = useStore((s) => s.project.cabinets);
  const s = { ...settings, ...cab.overrides };
  const b = cab.build ?? {};
  const putBuild = (patch: Partial<CaseBuild>) => {
    const next = { ...b, ...patch };
    (Object.keys(next) as (keyof CaseBuild)[]).forEach((k) => next[k] === undefined && delete next[k]);
    set({ build: Object.keys(next).length ? next : undefined });
  };
  const putOverride = <K extends keyof ShopSettings>(k: K, v: ShopSettings[K] | undefined) => {
    const next = { ...cab.overrides };
    if (v === undefined || v === settings[k]) delete next[k]; else next[k] = v;
    set({ overrides: Object.keys(next).length ? next : undefined });
  };
  const ends = resolveEnds(room, all, cab);
  const sides = (['left', 'right'] as const).map((side) => ({ side, panel: panelOn(cab, settings, side, ends[side]) }));
  const bare = sides.filter((x) => ends[x.side] && x.panel === 'none').map((x) => x.side);
  const panels = sides.filter((x) => x.panel !== 'none').map((x) => `${x.side} ${panelLabel[x.panel].toLowerCase()}`);
  const hasShelves = cab.rows.some((r) => (r.type === 'doors' || r.type === 'open') && r.shelves > 0);
  const hasOpen = cab.rows.some((r) => isOpenRow(r.type, r.covered));
  const solidTop = solidTopOf(cab);
  const autoSolid = cab.kind === 'base' && !b.top && solidTop;
  const joinery = b.joinery ?? 'standard';
  const backs = [0.25, 0.5, 0.75];
  return (
    <Section title="How it’s built">
      <CasePlywoodField cabs={[cab]} />
      <div className="grid2">
        {cab.kind === 'base' && (
          <Field label="Case top" htmlFor="as-top">
            <select id="as-top" value={solidTop ? 'solid' : 'stretchers'} onChange={(e) => {
              const want = e.target.value as 'solid' | 'stretchers';
              // The default follows the top row (open cubbies: solid); keep only a choice that differs from it
              const auto = solidTopOf({ ...cab, build: { ...cab.build, top: undefined } }) ? 'solid' : 'stretchers';
              putBuild({ top: want === auto ? undefined : want });
            }}>
              <option value="stretchers">Front & back stretchers</option>
              <option value="solid">{autoSolid ? 'Solid top (open cubbies at the top)' : 'Solid top (clean interior)'}</option>
            </select>
          </Field>
        )}
        {cab.kind !== 'base' && (
          <Field label="Case bottom" htmlFor="as-bottom">
            <select id="as-bottom" value={cab.noBottom ? (cab.bottomRail ? 'rail' : 'none') : cab.kind === 'wall' && cab.bottomFlush ? 'flush' : 'dado'} onChange={(e) => {
              const v = e.target.value;
              set(v === 'dado' ? { noBottom: false, bottomFlush: false } : v === 'flush' ? { noBottom: false, bottomFlush: true } : { noBottom: true, bottomRail: v === 'rail' });
            }}>
              <option value="dado">In dados, behind the bottom rail</option>
              {cab.kind === 'wall' && <option value="flush">Flush with the bottom of the face frame (hung high)</option>}
              <option value="none">None: sides stand on the counter (bookcase)</option>
              <option value="rail">None, but keep a face frame bottom rail</option>
            </select>
          </Field>
        )}
        <Field label="Back" htmlFor="as-back">
          <select id="as-back" value={s.backThickness} onChange={(e) => putOverride('backThickness', Number(e.target.value))}>
            {[...new Set([...backs, settings.backThickness])].sort((x, y) => x - y).map((t) => <option key={t} value={t}>{fmt(t)} in a rabbet{t === settings.backThickness ? ' (job standard)' : ''}</option>)}
          </select>
        </Field>
        {cab.kind !== 'base' && (
          <Field label="Hanging rail" htmlFor="as-rail">
            <select id="as-rail" value={s.hangingRails ? 'yes' : 'no'} onChange={(e) => putOverride('hangingRails', e.target.value === 'yes')}>
              <option value="yes">Yes, under the top{settings.hangingRails ? ' (job standard)' : ''}</option>
              <option value="no">No{!settings.hangingRails ? ' (job standard)' : ''}</option>
            </select>
          </Field>
        )}
        {hasShelves && (
          <Field label="Shelves" htmlFor="as-shelves">
            <select id="as-shelves" value={b.shelves ?? 'adjustable'} onChange={(e) => putBuild({ shelves: e.target.value === 'fixed' ? 'fixed' : undefined })}>
              <option value="adjustable">Adjustable, on pins</option>
              <option value="fixed">Fixed, in dados</option>
            </select>
          </Field>
        )}
        {hasOpen && (
          <Field label="Inside the open sections" htmlFor="as-int">
            <select id="as-int" value={b.interior ?? 'prefinished'} onChange={(e) => putBuild({ interior: e.target.value === 'prefinished' ? undefined : e.target.value as CaseBuild['interior'] })}>
              <option value="prefinished">Prefinished plywood, as is</option>
              {(s.finish !== 'stain' || b.interior === 'paint') && <option value="paint">Painted with the millwork (scuff & prime)</option>}
              {(s.finish === 'stain' || b.interior === 'stain') && <option value="stain">Stain and clear coat, with the millwork</option>}
              {(s.finish === 'stain' || b.interior === 'clear') && <option value="clear">Clear coat only, with the millwork</option>}
            </select>
          </Field>
        )}
        <Field label="Case joinery" htmlFor="as-join">
          <select id="as-join" value={joinery} onChange={(e) => putBuild({ joinery: e.target.value === 'standard' ? undefined : e.target.value as CaseBuild['joinery'] })}>
            <option value="standard">Glue & staples; pocket screws on bare ends</option>
            <option value="pocket">Pocket screws throughout</option>
            <option value="staples">Glue & staples throughout</option>
            <option value="confirmat">Confirmat screws</option>
          </select>
        </Field>
      </div>
      <ul className="assembly">
        <li>Face frame: glue and pocket screws.</li>
        <li>Case: {joinery === 'standard'
          ? `glue, then ${bare.length ? `pocket screws on the exposed ${bare.join(' and ')} side${bare.length > 1 ? 's' : ''}${bare.length < 2 ? ', staples elsewhere' : ''}` : 'staples'}`
          : joinery === 'pocket' ? 'glue and pocket screws from inside' : joinery === 'staples' ? 'glue and staples' : 'confirmat screws'}; bottom{cab.kind === 'base' ? '' : ' and top'} in {fmt(s.dadoDepth)} dados.</li>
        {cab.kind === 'base' && <li>{solidTop ? 'Solid plywood top in rabbets, so the inside reads finished.' : `Front and back stretchers, ${fmt(s.stretcherWidth)} wide, in rabbets.`}</li>}
        <li>Back: {fmt(s.backThickness)} in a {fmt(Math.max(s.backRabbetWidth, s.backThickness))} rabbet.</li>
        {hasShelves && <li>Shelves: {b.shelves === 'fixed' ? 'fixed, in dados' : 'adjustable, on pins'}.</li>}
        {hasOpen && b.interior === 'paint' && <li>Open sections: prefinished plywood scuffed, primed with a bonding primer and painted with the millwork; on the painting estimate.</li>}
        {hasOpen && (b.interior === 'stain' || b.interior === 'clear') && <li>Open sections: cut from {(settings.exposedPlywood || settings.plywood || 'the case plywood').toLowerCase()}{settings.exposedPlywood ? '' : ' (set an exposed plywood under Materials for veneer plywood)'}; {b.interior === 'stain' ? 'stained and clear coated' : 'clear coated'} with the millwork; on the finishing estimate.</li>}
        {panels.length > 0 && <li>End panel{panels.length > 1 ? 's' : ''}: {panels.join('; ')}.</li>}
      </ul>
      {panels.length > 0 && cab.rows.length > 1 && (
        <label className="check-inline" style={{ display: 'flex', gap: 6, margin: '6px 0' }}><input type="checkbox" checked={!!cab.splitEndPanels} onChange={(e) => set({ splitEndPanels: e.target.checked || undefined })} /> Divide the end panels to line up with the doors on the front</label>
      )}
      {(cab.height > 50 || cab.width > 50) && (
        <>
          <label className="check-inline" style={{ display: 'flex', gap: 6, margin: '6px 0' }}><input type="checkbox" checked={!cab.noCenterRail} onChange={(e) => set({ noCenterRail: e.target.checked ? undefined : true })} /> Eagle center rail on doors and panels over 50" (center stile over 50" wide)</label>
          {cab.noCenterRail && <p className="warn">Left off: Eagle doesn’t warrant 5-piece doors or panels over 50" without it. Fastened end panels are less of a worry than doors.</p>}
        </>
      )}
      <p className="hint">These change the cut list and the parts notes for this cabinet only. Shop standards set the usual way for every job.</p>
      {hasOpen && (
        <div className="order-actions">
          <button className="mini" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.rows.some((r) => isOpenRow(r.type, r.covered)) ? { ...c, build: { ...c.build, interior: b.interior } } : c)) }))}>
            Same for every cabinet with open sections
          </button>
        </div>
      )}
    </Section>
  );
}

function CornerSection({ cab, set }: { cab: Cabinet; set: (p: Partial<Cabinet>) => void }) {
  const room = useStore((s) => s.project.room);
  const len = wallLength(room, cab.wall);
  // Switching corners moves the cabinet to the other end of the wall
  const flip = (side: 'left' | 'right') => {
    if (cab.blind) set({ blind: { ...cab.blind, side }, offset: side === 'left' ? 0 : len - cab.width });
    if (cab.corner) set({ corner: { ...cab.corner, side }, offset: side === 'left' ? 0 : len - cab.width });
  };
  const side = cab.blind?.side ?? cab.corner!.side;
  return (
    <Section title={cab.corner ? 'Corner cabinet' : 'Blind corner'}>
      <div className="grid3">
        <Field label="Corner" htmlFor="cab-cside">
          <select id="cab-cside" value={side} onChange={(e) => flip(e.target.value as 'left' | 'right')}>
            <option value="left">Left end</option>
            <option value="right">Right end</option>
          </select>
        </Field>
        {cab.blind && (
          <Field label="Covered by neighbor" htmlFor="cab-bdead" hint="Its depth">
            <LengthInput id="cab-bdead" value={cab.blind.dead} min={0} onChange={(v) => set({ blind: { ...cab.blind!, dead: v! } })} />
          </Field>
        )}
        {cab.blind && (
          <Field label="Stile clearance" htmlFor="cab-bclr" hint="Past the 1 1/2&quot; stile">
            <LengthInput id="cab-bclr" value={cab.blind.clearance} min={0} onChange={(v) => set({ blind: { ...cab.blind!, clearance: v! } })} />
          </Field>
        )}
        {cab.corner && (
          <Field label="Along other wall" htmlFor="cab-w2">
            <LengthInput id="cab-w2" value={cab.corner.width2} min={cab.depth + 6} onChange={(v) => set({ corner: { ...cab.corner!, width2: v! } })} />
          </Field>
        )}
        {cab.corner && !cab.corner.lazySusan && (
          <Field label="Shelves" htmlFor="cab-csh">
            <select id="cab-csh" value={cab.rows[0]?.shelves ?? 0} onChange={(e) => set({ rows: cab.rows.map((r, i) => (i === 0 ? { ...r, shelves: Number(e.target.value) } : r)) })}>
              {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        )}
      </div>
      {cab.corner && cab.kind === 'base' && (
        <div className="checks">
          <label><input id="cab-susan" type="checkbox" checked={cab.corner.lazySusan} onChange={(e) => set({ corner: { ...cab.corner!, lazySusan: e.target.checked } })} /> Lazy susan (no shelves)</label>
        </div>
      )}
      <p className="hint">
        {cab.blind
          ? 'The cabinet on the other wall covers the blind area, which is left open. The blind stile is a regular face frame stile plus clearance for that cabinet’s doors and pulls. Give it more next to a dishwasher or range.'
          : 'An L-shaped case with a face frame on each wall and a bifold pair of doors. Bottom, top and shelves are cut as rectangles with the front corner notched out.'}
      </p>
    </Section>
  );
}

/** Sub-crown, raise and extra mouldings that build up the crown on a wall or tall cabinet. */
function CrownBuildEditor({ cab, set, species }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void; species: string }) {
  const settings = useStore((s) => s.project.settings);
  const b = { ...noCrownBuild, ...cab.crownBuild };
  const put = (patch: Partial<CrownBuild>) => set({ crownBuild: { ...b, ...patch } });
  const L = crownLayout(cab, settings);
  // Fronts' top edge, so a sub-crown that laps down over the doors gets flagged
  const frontTop = Math.max(0, ...buildParts(cab, settings).filter((p) => p.role === 'door' || p.role === 'drawerFront').flatMap((p) => p.boxes.map((x) => x.min[1] + x.size[1])));
  const overlap = b.subCrown > 0 ? frontTop - L.subBottom : 0;
  const ceiling = useStore((s) => s.project.room.height);
  const all = useStore((s) => s.project.cabinets);
  const commit = useStore((s) => s.commit);
  const fit = crownFit(cab, settings, ceiling);
  const others = all.filter((c) => c.id !== cab.id && c.wall === cab.wall && (crownFit(c, settings, ceiling)?.over ?? 0) > 1e-3);
  return (
    <div className="crown-build">
      <h4>Crown build</h4>
      <div className="grid3">
        <Field label="Flat sub-crown" htmlFor="cb-sub">
          <LengthInput id="cb-sub" value={b.subCrown || null} allowAuto placeholder="none" onChange={(v) => put({ subCrown: v ?? 0 })} />
        </Field>
        <Field label={L.seat > 0 ? "Raise above the case" : "Raise above top"} htmlFor="cb-rise">
          <LengthInput id="cb-rise" value={b.rise || null} allowAuto placeholder="0" onChange={(v) => put({ rise: v ?? 0 })} />
        </Field>
        <Field label="Crown down from top" htmlFor="cb-drop">
          <LengthInput id="cb-drop" value={b.drop || null} allowAuto placeholder="0" onChange={(v) => put({ drop: v ?? 0 })} />
        </Field>
      </div>
      {b.extra.map((num, i) => (
        <MoldSlot
          key={i}
          kind="crown"
          label={`Under crown ${i + 1}`}
          num={num}
          species={species}
          onChange={(n) => put({ extra: n ? b.extra.map((x, j) => (j === i ? n : x)) : b.extra.filter((_, j) => j !== i) })}
          extra={<button className="mini" onClick={() => put({ extra: b.extra.filter((_, j) => j !== i) })}>Remove</button>}
        />
      ))}
      <div className="order-actions">
        <button className="mini" onClick={() => put({ extra: [...b.extra, ''] })}>Add moulding under crown</button>
        {frontTop > 0 && L.top - frontTop > 0.25 && Math.abs(b.subCrown - (L.top - frontTop)) > 1e-3 && (
          <button className="mini" title="Sub-crown from the top of the doors to the top of the build" onClick={() => put({ subCrown: Math.round((L.top - frontTop) * 16) / 16 })}>Fit sub-crown above doors ({fmt(L.top - frontTop)})</button>
        )}
      </div>
      <SubCrownOnTop cab={cab} />
      {overlap > 1e-3 && <p className="warn">The sub-crown laps {fmt(overlap)} down over the doors. Make it shorter or raise it.</p>}
      {fit && fit.over > 1e-3 && (
        <div className="warn">
          The crown is {fmt(fit.over)} too tall: case top {fmt(fit.caseTop)} + crown drop {fmt(fit.drop)}{b.rise ? ` + ${fmt(b.rise)} raise` : ''} = {fmt(fit.top)}, ceiling {fmt(ceiling)}.
          <div className="order-actions">
            <button className="mini" onClick={() => set({ height: cab.height - fit.over })}>Shorten {cab.name} to {fmt(cab.height - fit.over)}</button>
            {others.length > 0 && <button className="mini" onClick={() => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => { const f = c.wall === cab.wall ? crownFit(c, p.settings, p.room.height) : null; return f && f.over > 1e-3 ? { ...c, height: c.height - f.over } : c; }) }))}>Shorten all {others.length + 1} on this wall so the crown meets the ceiling</button>}
          </div>
        </div>
      )}
      <p className="hint">
        {L.seat > 0
          ? <>With no sub-crown the crown sits on the case: its bottom at the top of the case, on a 3/4" plywood nailer {fmt(L.seat)} tall (the crown’s height). Raise it to lift it further. Add a sub-crown to set the crown on its face instead.</>
          : <>The sub-crown is flat stock with its face flush with the doors; it’s on the Solid wood list with the face frames. Raising the build adds a 3/4" plywood nailer on the cabinet top.</>}
        {' '}Crown top: {fmt(L.crownTop)} off the cabinet bottom{L.top !== cab.height ? `, ${fmt(L.top - cab.height)} above the case` : ''}{cab.elevation ? `, ${fmt(cab.elevation + L.crownTop)} off the floor` : ''}.
      </p>
    </div>
  );
}

/** Plinth, capital and panel breaks on a pilaster. */
function PilasterSection({ cab, set }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void }) {
  const ps = pilasterOf(cab);
  const all = useStore((s) => s.project.cabinets);
  const put = (patch: Partial<typeof ps>) => set({ pilaster: { ...ps, ...patch } });
  const commit = useStore((st) => st.commit);
  const settings = useStore((st) => st.project.settings);
  // The deepest cabinet touching either side: how far the pilaster stands out is measured from it
  const beside = Math.max(0, ...all.filter((o) => o.kind !== 'pilaster' && o.wall === cab.wall && (Math.abs(o.offset + o.width - cab.offset) < 0.25 || Math.abs(o.offset - cab.offset - cab.width) < 0.25)).map((o) => (o.wallInset ?? 0) + o.depth));
  // Neighbours' tops on this wall, offered as break heights (the base cabinet top, typically)
  const tops = [...new Set(all.filter((c) => c.wall === cab.wall && c.id !== cab.id && c.kind === 'base').map((c) => c.height + (c.countertop ? c.topThickness ?? 1.25 : 0)))].filter((h) => !ps.breaks.some((b) => Math.abs(b - h) < 1e-3));
  return (
    <Section title="Pilaster">
      <div className="grid3">
        <Field label="Face" htmlFor="pil-face">
          <select id="pil-face" value={ps.face} onChange={(e) => put({ face: e.target.value as 'shop' | 'eagle' })}>
            <option value="shop">Shop-built frame & panel</option>
            <option value="eagle">Eagle panels</option>
          </select>
        </Field>
        {ps.face === 'shop' && (
          <Field label="Built as" htmlFor="pil-build">
            <select id="pil-build" value={ps.build ?? ''} onChange={(e) => put({ build: (e.target.value || undefined) as 'box' | 'face' | undefined })}>
              <option value="">Face only between cabinets, a box when alone</option>
              <option value="face">Face only (stiles, rails, panel), on the cabinets beside it</option>
              <option value="box">Plywood box behind the face</option>
            </select>
          </Field>
        )}
        {ps.face === 'shop' && <Field label="Stiles" htmlFor="pil-stile"><LengthInput id="pil-stile" value={ps.stile} onChange={(v) => put({ stile: v ?? defaultPilaster.stile })} /></Field>}
        {ps.face === 'shop' && <Field label="Top & bottom rails" htmlFor="pil-rail"><LengthInput id="pil-rail" value={ps.rail} onChange={(v) => put({ rail: v ?? defaultPilaster.rail })} /></Field>}
        <Field label="Plinth block (0 = none)" htmlFor="pil-plinth"><LengthInput id="pil-plinth" value={ps.plinth} onChange={(v) => put({ plinth: v ?? 0 })} /></Field>
        <Field label="Capital block" htmlFor="pil-cap"><LengthInput id="pil-cap" value={ps.capital} onChange={(v) => put({ capital: v ?? 0 })} /></Field>
        <Field label="Frame stock" htmlFor="pil-species">
          <select id="pil-species" value={ps.species ?? ''} onChange={(e) => put({ species: e.target.value || undefined })}>
            <option value="">Job face frame stock</option>
            {lumberNames().map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </Field>
        {ps.face === 'shop' && (
          <Field label="Frame joinery" htmlFor="pil-join">
            <select id="pil-join" value={ps.joinery ?? ''} onChange={(e) => put({ joinery: (e.target.value || undefined) as FrameJoinery | undefined })}>
              <option value="">Shop standard ({joineryLabel[settings.ffJoinery ?? 'pocket']})</option>
              {(Object.keys(joineryLabel) as FrameJoinery[]).map((k) => <option key={k} value={k}>{joineryLabel[k]}</option>)}
            </select>
          </Field>
        )}
        <Field label="Blocks proud of panel" htmlFor="pil-proud"><LengthInput id="pil-proud" value={ps.proud} onChange={(v) => put({ proud: v ?? 0 })} /></Field>
        {beside > 0 && (
          <Field label="Proud of the cabinets beside it" htmlFor="pil-standout" hint="Sets its depth">
            <LengthInput id="pil-standout" value={Math.round((cab.depth - beside) * 16) / 16} onChange={(v) => set({ depth: beside + (v ?? 0) })} />
          </Field>
        )}
      </div>
      <label className="chk-row"><input type="checkbox" checked={!!ps.wrap} onChange={(e) => {
        // Start from the room baseboard the cabinets beside it use
        const nb = all.find((c) => c.wall === cab.wall && c.base?.style === 'baseboard');
        put({ wrap: e.target.checked ? { h: nb?.base?.height ?? 6, cap: nb?.base?.cap ?? 0, t: 0.75 } : undefined });
      }} /> Baseboard and cap wrap the plinth</label>
      {ps.wrap && (
        <div className="grid3">
          <Field label="Baseboard" htmlFor="pil-wh"><LengthInput id="pil-wh" value={ps.wrap.h} onChange={(v) => put({ wrap: { ...ps.wrap!, h: v ?? 0 } })} /></Field>
          <Field label="Cap" htmlFor="pil-wc"><LengthInput id="pil-wc" value={ps.wrap.cap} onChange={(v) => put({ wrap: { ...ps.wrap!, cap: v ?? 0 } })} /></Field>
          <Field label="Thickness" htmlFor="pil-wt"><LengthInput id="pil-wt" value={ps.wrap.t} onChange={(v) => put({ wrap: { ...ps.wrap!, t: v ?? 0.75 } })} /></Field>
        </div>
      )}
      {all.filter((c) => c.kind === 'pilaster' && c.id !== cab.id).length > 0 && (
        <div className="order-actions"><button className="mini" onClick={() => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => {
          if (c.kind !== 'pilaster' || c.id === cab.id) return c;
          // Same projection past its own neighbours, so they all stand out alike
          const nb = Math.max(0, ...p.cabinets.filter((o) => o.kind !== 'pilaster' && o.wall === c.wall && (Math.abs(o.offset + o.width - c.offset) < 0.25 || Math.abs(o.offset - c.offset - c.width) < 0.25)).map((o) => (o.wallInset ?? 0) + o.depth));
          return { ...c, ...(nb > 0 && beside > 0 ? { depth: nb + cab.depth - beside } : {}), pilaster: { ...pilasterOf(c), plinth: ps.plinth, capital: ps.capital, stile: ps.stile, rail: ps.rail, proud: ps.proud, wrap: ps.wrap } };
        }) }))}>Same plinth, capital, frame, base wrap and projection on the other pilasters</button></div>
      )}
      {ps.wrap && ps.plinth === 0 && <p className="hint">No plinth block: the {fmt(ps.wrap.h + ps.wrap.cap)} base and cap go straight on the pilaster face, and the bottom rail runs from the floor to {fmt(ps.rail)} above the cap.</p>}
      {ps.wrap && ps.plinth > 0 && ps.plinth < ps.wrap.h + ps.wrap.cap && <p className="hint">The {fmt(ps.wrap.h + ps.wrap.cap)} base and cap cover the whole {fmt(ps.plinth)} plinth block. Set the plinth to 0 for no block.</p>}
      <h4 className="sub">Panel breaks</h4>
      {ps.breaks.map((b, i) => (
        <div key={i} className="row-inline">
          <LengthInput id={`pil-brk-${i}`} value={b} onChange={(v) => put({ breaks: ps.breaks.map((x, j) => (j === i ? v ?? x : x)) })} />
          <span className="muted">off the floor</span>
          <button className="mini" onClick={() => put({ breaks: ps.breaks.filter((_, j) => j !== i) })}>Remove</button>
        </div>
      ))}
      <div className="order-actions">
        <button className="mini" onClick={() => put({ breaks: [...ps.breaks, Math.round(cab.height / 2)] })}>Add break</button>
        {tops.map((h) => <button key={h} className="mini" onClick={() => put({ breaks: [...ps.breaks, h] })}>Break at base top ({fmt(h)})</button>)}
        <Field label={ps.face === 'shop' ? 'Rail at breaks' : 'Band at breaks'} htmlFor="pil-band"><LengthInput id="pil-band" value={ps.band} onChange={(v) => put({ band: v ?? defaultPilaster.band })} /></Field>
        <Field label="Moulding on the bands (profile #)" htmlFor="pil-bm">
          <input id="pil-bm" list="pil-mold-list" value={ps.bandMold ?? ''} placeholder="none" onChange={(e) => put({ bandMold: e.target.value.trim() || undefined })} />
          <datalist id="pil-mold-list">{railMoldOptions.map((p) => <option key={p.num} value={p.num}>{`${p.category}, ${fmt(p.w)} × ${fmt(p.t)}`}</option>)}</datalist>
        </Field>
        {ps.bandMold && ps.breaks.length > 0 && <p className="hint">Centered on each band, across the face and returned to the casework beside it. Line the bands up with the cabinets’ rail mouldings: same profile, same height.</p>}
      </div>
      {ps.face === 'shop' && (
        <>
          <div className="grid3">
            <Field label="Panel" htmlFor="pil-pt"><LengthInput id="pil-pt" value={ps.panelThickness} onChange={(v) => put({ panelThickness: v ?? defaultPilaster.panelThickness })} /></Field>
            <Field label="Rabbet" htmlFor="pil-rab"><LengthInput id="pil-rab" value={ps.rabbet} onChange={(v) => put({ rabbet: v ?? defaultPilaster.rabbet })} /></Field>
          </div>
          <MoldSlot kind="panel" num={ps.panelMold} species={useStore.getState().project.settings.moldSpecies} onChange={(n) => put({ panelMold: n })}
            extra={ps.panelMold && <button className="mini" onClick={() => put({ panelMold: undefined })}>Remove</button>} />
        </>
      )}
      <p className="hint">
        {ps.face === 'shop'
          ? `Stiles and rails from ${ps.species ? ps.species.toLowerCase() : 'the face frame stock'} (on the Solid wood list), with ${pilasterSections(cab).length} MDF panel${pilasterSections(cab).length > 1 ? 's' : ''} let into a rabbet from the back (on the sheet cut list), on a 3/4" plywood box.`
          : `${pilasterSections(cab).length} recessed panel${pilasterSections(cab).length > 1 ? 's' : ''} ordered from Eagle in the job’s door style, on a 3/4" plywood box.`} Depth runs from the wall to the panel face; set it so the pilaster stands proud of the cabinets beside it. Base moulding and crown wrap it and return to the neighbours.
      </p>
    </Section>
  );
}

/** Grade, face thickness and exposed ends of a floating shelf. */
function FloatingShelfSection({ cab, set }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void }) {
  const settings = useStore((s) => s.project.settings);
  const room = useStore((s) => s.project.room);
  const all = useStore((s) => s.project.cabinets);
  const f = floatingOf(cab);
  const ends = resolveEnds(room, all, cab);
  const [gap2, setGap2] = useState(14);
  // Another shelf the same size, the spacing above or below this one (top to top)
  const stack = (dir: 1 | -1) => useStore.getState().commit((p) => {
    // Step past shelves already stacked there, so the new one lands in the next open spot
    const clash = (y: number) => p.cabinets.some((o) => o.id !== cab.id && o.wall === cab.wall && o.offset < cab.offset + cab.width && cab.offset < o.offset + o.width && o.elevation < y + cab.height && y < o.elevation + o.height);
    let y = cab.elevation + dir * gap2;
    while (clash(y) && y > 0 && y < p.room.height) y += dir * gap2;
    if (y < 0 || y + cab.height > p.room.height) return p;
    const copy = { ...cab, id: uid('cab'), name: nextName('shelf', p.cabinets), elevation: y };
    return { ...p, cabinets: [...p.cabinets, copy] };
  });
  const gap = bracketGap(cab, settings);
  return (
    <Section title={f.support === 'cleat' ? 'Closet shelf on cleats' : 'Floating shelf'}>
      <Field label="Built as" htmlFor="fs-support">
        <select id="fs-support" value={f.support ?? 'floating'} onChange={(e) => {
          const support = e.target.value as 'floating' | 'cleat';
          // A closet shelf is the plywood and its nosing; a floating shelf is thick enough for the bracket
          set({ floating: { ...f, support: support === 'floating' ? undefined : support }, height: support === 'cleat' ? 1.5 : Math.max(cab.height, 2.5) });
        }}>
          <option value="floating">Floating shelf (concealed bracket)</option>
          <option value="cleat">Closet shelf on cleats (shoes, linens)</option>
        </select>
      </Field>
      {f.support === 'cleat' && <label className="chk-row"><input type="checkbox" checked={!!f.rod} onChange={(e) => set({ floating: { ...f, rod: e.target.checked || undefined } })} /> Closet rod under it (sockets at its ends)</label>}
      {f.support === 'cleat' && <p className="hint">3/4" plywood with a solid nosing on the front ({fmt(cab.height)} tall), on 1x2 cleats screwed to the wall behind it and at any end that meets a wall or another shelf.</p>}
      <div className="grid3">
        <Field label="Grade" htmlFor="fs-grade">
          <select id="fs-grade" value={f.grade} onChange={(e) => set({ floating: { ...f, grade: e.target.value as 'paint' | 'stain' } })}>
            <option value="paint">Paint grade</option>
            <option value="stain">Stain grade ({settings.woodSpecies})</option>
          </select>
        </Field>
        {f.support !== 'cleat' && <Field label="Solid face" htmlFor="fs-face"><LengthInput id="fs-face" value={f.face} onChange={(v) => set({ floating: { ...f, face: v ?? 0.75 } })} /></Field>}
        {f.support !== 'cleat' && <Field label="Brackets" htmlFor="fs-brk">
          <input id="fs-brk" inputMode="numeric" placeholder={`${bracketCount({ ...cab, floating: { ...f, brackets: undefined } })} (auto)`} value={f.brackets ?? ''}
            onChange={(e) => { const n = parseInt(e.target.value, 10); set({ floating: { ...f, brackets: Number.isFinite(n) && n > 0 ? n : undefined } }); }} />
        </Field>}
      </div>
      {f.support !== 'cleat' && <div className="grid2">
        <Field label="Corbels under it" htmlFor="fs-corb">
          <select id="fs-corb" value={f.corbels ?? 0} onChange={(e) => set({ floating: { ...f, corbels: Number(e.target.value) || undefined } })}>
            {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n ? n : 'None (floating)'}</option>)}
          </select>
        </Field>
        {(f.corbels ?? 0) > 0 && (
          <Field label="Corbel" htmlFor="fs-corb-code">
            <select id="fs-corb-code" value={f.corbelPart ? `part:${f.corbelPart.id}` : f.corbelCode ?? ''} onChange={(e) => { const v = e.target.value; const part = v.startsWith('part:') ? (useShop.getState().parts[v.slice(5)] ?? (f.corbelPart?.id === v.slice(5) ? f.corbelPart : undefined)) : undefined; set({ floating: { ...f, corbelPart: part, corbelCode: part ? undefined : v || undefined } }); }}>
              <option value="">Shop-made 3-1/2" × 7"</option>
              <CustomPartOptions current={f.corbelPart} />
              <optgroup label="Next Day">{corbelCatalog.map((k) => <option key={k.code} value={k.code}>{corbelLabel(k)}</option>)}</optgroup>
            </select>
          </Field>
        )}
      </div>}
      <div className="order-actions">
        <span className="muted">Stack another:</span>
        <button className="mini" onClick={() => stack(1)}>Above</button>
        <button className="mini" onClick={() => stack(-1)}>Below</button>
        <Field label="Spacing" htmlFor="fs-gap"><LengthInput id="fs-gap" value={gap2} onChange={(v) => setGap2(v ?? 14)} /></Field>
      </div>
      <div className="ends">
        {(['left', 'right'] as const).map((side) => {
          const key = side === 'left' ? 'leftEnd' : 'rightEnd';
          return (
            <Field key={side} label={`${side === 'left' ? 'Left' : 'Right'} end`} htmlFor={`fs-${side}`}>
              <select id={`fs-${side}`} value={cab[key] ?? 'auto'} onChange={(e) => set({ [key]: e.target.value as EndMode })}>
                <option value="auto">Auto ({ends[side] ? 'end cap' : 'against wall'})</option>
                <option value="exposed">End cap</option>
                <option value="hidden">Against wall / cabinet</option>
              </select>
            </Field>
          );
        })}
      </div>
      <p className="hint">{bracketCount(cab)} × {bracketLength(cab)}" brackets (<a href={bracketProduct.url} target="_blank" rel="noreferrer">Amazon</a>), on studs at 16" centers unless set; the bracket is 2" shorter than the shelf is deep. {finishedEnds(ends) === 2 ? 'Both ends finished.' : finishedEnds(ends) === 1 ? 'One finished end.' : 'No finished ends.'} Bracket price is in Estimate.</p>
      {gap < 0.375 && <p className="warn">Only {fmt(gap)} between the top and bottom for the bracket. Make the shelf thicker.</p>}
      <p className="hint">
        {fmt(settings.boxThickness)} plywood top and bottom ({shelfPly(cab, settings)}, on the sheet cut list) with the solid face{ends.left || ends.right ? ' and end caps' : ''} mitered to them, leaving {fmt(gap)} for the bracket.
        {f.grade === 'paint' ? ' Solid stock comes from the face frame stock.' : ` Solid stock is ${settings.woodSpecies} on the Solid wood list.`}
      </p>
    </Section>
  );
}

function BaseSection({ cab, set }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void }) {
  const settings = useStore((s) => s.project.settings);
  const b = baseOf(cab);
  const s = cab.overrides ? { ...settings, ...cab.overrides } : settings;
  const L = baseLayout(cab, s);
  const put = (patch: Partial<typeof b>) => set({ base: { ...b, ...patch } });
  const cap = profileByNum(cab.baseMold);
  const commit = useStore((st) => st.commit);
  const others = useStore((st) => st.project.cabinets).filter((c) => c.id !== cab.id && c.wall === cab.wall && floorStanding(c));
  const allFloor = useStore((st) => st.project.cabinets).filter(floorStanding);
  return (
    <Section title="Base">
      <div className="grid3">
        <Field label="Base" htmlFor="base-style">
          <select id="base-style" value={b.style} onChange={(e) => { const style = e.target.value as typeof b.style; if (style === 'kick' && cab.baseMold) set({ base: { ...b, style }, baseMold: undefined }); else put({ style }); }}>
            {Object.entries(baseStyles).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        {b.style !== 'kick' && !L.molded && (
          <Field label={b.style === 'arch' ? 'Skirt height' : 'Board height'} htmlFor="base-h"><LengthInput id="base-h" value={b.height} onChange={(v) => put({ height: v ?? 4.5 })} /></Field>
        )}
        {b.style === 'baseboard' && !cab.baseMold && (
          <Field label="Custom cap" htmlFor="base-cap"><LengthInput id="base-cap" value={b.cap ?? 0} onChange={(v) => put({ cap: v ?? 0 })} /></Field>
        )}
        {b.style === 'arch' && (
          <Field label="Build" htmlFor="base-build">
            <select id="base-build" value={b.build} onChange={(e) => put({ build: e.target.value as typeof b.build })}>
              {Object.entries(archBuilds).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        )}
      </div>
      {b.style === 'kick' && cab.kind !== 'wall' && (
        <>
          <label className="check-inline"><input type="checkbox" checked={!!b.separate} onChange={(e) => put({ separate: e.target.checked || undefined })} /> Separate toe kick base (one ladder for the run; the cases sit on it)</label>
          {b.separate && <label className="check-inline"><input type="checkbox" checked={!!b.sleepers} onChange={(e) => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((o) => (o.wall === cab.wall && floorStanding(o) && !o.island && baseOf(o).separate ? { ...o, base: { ...defaultBase, ...o.base, sleepers: e.target.checked || undefined } } : o)) }))} /> On 2x4 sleepers (carpet stays: 2x4s screwed down flat first, the ladder 2" shorter on top for shims; the whole wall)</label>}
          {(() => {
            const wallCabs = useStore.getState().project.cabinets.filter((o) => o.wall === cab.wall && floorStanding(o) && !o.island && baseOf(o).style === 'kick');
            const all = wallCabs.every((o) => baseOf(o).separate);
            return wallCabs.length > 1 && (
              <p className="hint">{all ? `Every floor cabinet on this wall (${wallCabs.map((o) => o.name).join(', ')}) sits on it: touching cases share one continuous ladder and skin, carried on the first one's parts.` : 'Touching cases on a separate base share one continuous ladder and skin.'}{' '}
                <button className="link-btn" onClick={() => useStore.getState().commit((p) => ({ ...p, cabinets: p.cabinets.map((o) => (wallCabs.some((w) => w.id === o.id) ? { ...o, base: { ...defaultBase, ...o.base, separate: all ? undefined : true } } : o)) }))}>
                  {all ? 'Take every cabinet on this wall off it' : `Put every floor cabinet on this wall on it (${wallCabs.length})`}
                </button>
              </p>
            );
          })()}
        </>
      )}
      {b.style === 'baseboard' && (
        <div className="grid3">
          <label className="check-inline" style={{ display: 'flex', gap: 6, alignItems: 'center', gridColumn: 'span 2' }}><input type="checkbox" checked={(b.platform ?? 0) > 0} onChange={(e) => put({ platform: e.target.checked ? Math.min(3.5, Math.max(1, L.top + s.bottomRailWidth - 1.5)) : undefined })} /> Sit the cases on a leveled platform</label>
          {(b.platform ?? 0) > 0 && <Field label="Platform height" htmlFor="base-plat"><LengthInput id="base-plat" value={b.platform ?? 3.5} onChange={(v) => put({ platform: v ?? undefined })} /></Field>}
          {(b.platform ?? 0) > 0 && <label className="check-inline" style={{ display: 'flex', gap: 6, alignItems: 'center', gridColumn: 'span 2' }}><input type="checkbox" checked={!!b.runBase} onChange={(e) => put({ runBase: e.target.checked || undefined })} /> A separate base under the run (cases and face frames sit on it, the baseboard on its front)</label>}
          {(b.platform ?? 0) > 0 && b.runBase && <Field label="Built in sections" htmlFor="base-secs"><input id="base-secs" inputMode="numeric" value={b.sections ?? ''} placeholder="auto" onChange={(e) => { const v = parseInt(e.target.value, 10); put({ sections: Number.isFinite(v) && v > 0 ? v : undefined }); }} /></Field>}
          {(b.platform ?? 0) > 0 && b.runBase && <Field label="Off the wall (to shim)" htmlFor="base-set"><LengthInput id="base-set" value={b.setBack ?? 0.5} onChange={(v) => put({ setBack: v ?? undefined })} /></Field>}
        </div>
      )}
      <div className="order-actions">
        {others.length > 0 && <button className="mini" onClick={() => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (others.some((o) => o.id === c.id) ? { ...c, base: { ...b }, baseMold: cab.baseMold } : c)) }))}>Same base on the other {others.length} on this wall</button>}
        {allFloor.length > 1 && <button className="mini" onClick={() => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.id !== cab.id && floorStanding(c) ? { ...c, base: { ...b }, baseMold: cab.baseMold } : c)) }))}>Same base on every floor cabinet in the job ({allFloor.length})</button>}
      </div>
      {b.style === 'arch' && (
        <div className="grid3">
          <Field label="Shape" htmlFor="base-shape">
            <select id="base-shape" value={b.shape} onChange={(e) => put({ shape: e.target.value as typeof b.shape })}>
              {Object.entries(archShapes).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Cutout height" htmlFor="base-rise"><LengthInput id="base-rise" value={b.rise} onChange={(v) => put({ rise: v ?? 3 })} /></Field>
          <Field label="Foot width" htmlFor="base-foot"><LengthInput id="base-foot" value={b.foot} onChange={(v) => put({ foot: v ?? 2.25 })} /></Field>
        </div>
      )}
      {b.style === 'arch' && <SkirtPreview cab={cab} />}
      <p className="hint">
        {b.style === 'kick'
          ? `Recessed ${fmt(s.toeKickHeight)} toe kick.`
          : `Cabinet height stays ${fmt(cab.height)}: the base takes ${fmt(L.top)}${cap ? ` (with the ${profileLabel(cap)} cap)` : ''}, a ${fmt(s.bottomRailWidth)} rail shows above it, and the openings shorten to suit.`}
        {b.style === 'baseboard' && (L.molded
          ? ` Baseboard ${cap ? profileLabel(cap) : ''}, ${fmt(L.top)} from the floor${cab.island ? ', all four sides' : ', wrapping exposed ends back to the wall'}. The stiles run to the floor; the bottom rail stops ${fmt(L.railY)} short of it as the baseboard nailer, ${fmt(s.bottomRailWidth)} showing above the baseboard. ${L.platform ? `The cases sit on a ${fmt(L.platform)} platform, leveled once for the run (it's in the cut list).` : `The case stands ${fmt(L.lift)} off the floor, room to level.`}`
          : (cab.island ? ' The board wraps all four sides of the island.' : ' The board wraps exposed ends back to the wall.') + ' Pick a baseboard (3" or taller, used from the floor) or a cap for the flat board under Mouldings → Base.')}
        {b.style === 'arch' && (b.build === 'applied'
          ? ' The skirt is applied to the face frame and wraps exposed ends; a recessed toe kick sits behind the cutout.'
          : ' The stiles run to the floor as feet and the cutout comes out of a wide bottom rail. Exposed ends get a matching cut.')}
      </p>
    </Section>
  );
}

/** The skirt or rail profile, drawn to scale across the cabinet's width. */
function SkirtPreview({ cab }: { cab: Cabinet }) {
  const b = baseOf(cab);
  const W = cab.width, h = Math.max(b.height, b.rise + 0.75) + 1.5;
  const pts = cutOutline(W, h, b.foot, W - b.foot, b.shape, Math.min(b.rise, h - 0.75));
  return (
    <svg className="skirt-preview" viewBox={`-0.5 -0.5 ${W + 1} ${h + 1}`} role="img" aria-label="Skirt profile" style={{ width: '100%', height: 'auto', maxHeight: 90 }}>
      <path d={`M${pts.map(([u, v]) => `${u},${h - v}`).join(' L')} Z`} fill="var(--sunk)" stroke="currentColor" strokeWidth={0.12} />
    </svg>
  );
}

/** Notes for the drawings, each for the customer, the shop, or both; plus what the drawings already call out. */
function NotesSection({ cab, set }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void }) {
  const project = useStore((s) => s.project);
  const notes = cab.notes ?? [];
  const put = (id: string, patch: Partial<CabinetNote>) => set({ notes: notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  const auto = cabinetCallouts(project, { ...cab, notes: [] });
  return (
    <Section title="Notes for the drawings" aside={<button className="mini" onClick={() => set({ notes: [...notes, { id: uid('note'), text: '', for: 'both' }] })}>Add note</button>}>
      {notes.map((n) => (
        <div key={n.id} className="note-row">
          <input aria-label="Note" value={n.text} placeholder="Glass in the upper doors, outlet in the back…" onChange={(e) => put(n.id, { text: e.target.value })} />
          <select aria-label="Shown to" value={n.for} onChange={(e) => put(n.id, { for: e.target.value as CabinetNote['for'] })}>
            <option value="both">Both</option>
            <option value="customer">Customer</option>
            <option value="shop">Shop</option>
          </select>
          <button className="icon-btn" aria-label="Remove note" onClick={() => set({ notes: notes.filter((x) => x.id !== n.id) })}>×</button>
        </div>
      ))}
      {auto.length > 0 && (
        <>
          <p className="hint">Already called out from the design:</p>
          <ul className="assembly">{auto.map((n) => <li key={n.text}>{n.text} <span className="muted">({n.for === 'both' ? 'both' : n.for})</span></li>)}</ul>
        </>
      )}
    </Section>
  );
}

/** Each stile and rail of this cabinet's face frame; blank follows the cabinet's standard widths. */
/** A base with an open upper standing on it, drawn as two cabinets but built as one. */
function OnePiece({ cab }: { cab: Cabinet }) {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const select = useStore((s) => s.select);
  const upper = upperOn(project, cab);
  if (!upper) return null;
  const pairs = stackedPairs(project).length;
  const one = () => commit((p) => {
    const u = upperOn(p, p.cabinets.find((c) => c.id === cab.id)!);
    if (!u) return p;
    const t = combine(p.cabinets.find((c) => c.id === cab.id)!, u, p.settings);
    return { ...p, cabinets: p.cabinets.filter((c) => c.id !== u.id).map((c) => (c.id === cab.id ? t : c)) };
  });
  const all = () => commit((p) => ({ ...p, cabinets: combineAll(p).cabinets }));
  return (
    <div className="one-piece">
      <p><b>{upper.name}</b> stands on this base. Built as one piece? The doors keep their size and the top becomes a ledge at the same height.</p>
      <div className="order-actions">
        <button onClick={() => { one(); select(cab.id); }}>Make {cab.name} + {upper.name} one piece</button>
        {pairs > 1 && <button onClick={all}>All {pairs} on this job</button>}
      </div>
    </div>
  );
}

function FrameWidths({ cab, settings, set, setRow }: { cab: Cabinet; settings: ShopSettings; set: (p: Partial<Cabinet>) => void; setRow: (id: string, patch: Partial<FaceRow>) => void }) {
  const s = cab.overrides ? { ...settings, ...cab.overrides } : settings;
  const changed = [cab.stileLeftWidth, cab.stileRightWidth, cab.overrides?.topRailWidth, cab.overrides?.bottomRailWidth, ...cab.rows.map((r) => r.railAbove)].filter((v) => v != null).length;
  const ov = (k: 'topRailWidth' | 'bottomRailWidth', v: number | null) => {
    const next = { ...cab.overrides, [k]: v ?? undefined };
    if (v == null) delete next[k];
    set({ overrides: Object.keys(next).length ? next : undefined });
  };
  const rowName = (i: number) => rowTypes.find((t) => t.v === cab.rows[i].type)?.label.toLowerCase() ?? 'row';
  return (
    <details className="overrides" open={changed > 0}>
      <summary>Stile & rail widths{changed > 0 && <span className="badge-on">{changed} changed</span>}</summary>
      <p className="hint">Blank follows the standard. A tall top rail for a ladder rail, a wide stile at a wall, a deeper rail over a drawer.</p>
      <div className="grid3">
        <Field label="Left stile" htmlFor="fw-sl"><LengthInput id="fw-sl" value={cab.stileLeftWidth ?? null} allowAuto placeholder={fmt(s.stileWidth)} onChange={(v) => set({ stileLeftWidth: v ?? undefined })} /></Field>
        <Field label="Right stile" htmlFor="fw-sr"><LengthInput id="fw-sr" value={cab.stileRightWidth ?? null} allowAuto placeholder={fmt(s.stileWidth)} onChange={(v) => set({ stileRightWidth: v ?? undefined })} /></Field>
        <Field label="Top rail" htmlFor="fw-top"><LengthInput id="fw-top" value={cab.overrides?.topRailWidth ?? null} allowAuto placeholder={fmt(settings.topRailWidth)} onChange={(v) => ov('topRailWidth', v)} /></Field>
        {cab.rows.slice(1).map((r, j) => (
          <Field key={r.id} label={`Rail above row ${j + 2} (${rowName(j + 1)})`} htmlFor={`fw-r-${r.id}`}>
            <LengthInput id={`fw-r-${r.id}`} value={r.railAbove ?? null} allowAuto placeholder={fmt(s.midRailWidth)} onChange={(v) => setRow(r.id, { railAbove: v ?? undefined })} />
          </Field>
        ))}
        {cab.rows.slice(1).map((r, j) => (
          <Field key={`m-${r.id}`} label={`Moulding on that rail (profile #)`} htmlFor={`fw-rm-${r.id}`}>
            <input id={`fw-rm-${r.id}`} list="rail-mold-list" value={r.railMold ?? ''} placeholder="none" onChange={(e) => setRow(r.id, { railMold: e.target.value.trim() || undefined })} />
          </Field>
        ))}
        {cab.rows.slice(1).filter((r) => r.railMold).map((r) => (
          <Field key={`mb-${r.id}`} label="Rail showing below the moulding" htmlFor={`fw-rb-${r.id}`}>
            <LengthInput id={`fw-rb-${r.id}`} value={r.railMoldBelow ?? null} allowAuto placeholder="centered" onChange={(v) => setRow(r.id, { railMoldBelow: v ?? undefined })} />
          </Field>
        ))}
        <datalist id="rail-mold-list">{railMoldOptions.map((p) => <option key={p.num} value={p.num}>{`${p.category}, ${fmt(p.w)} × ${fmt(p.t)}`}</option>)}</datalist>
        <Field label="Bottom rail" htmlFor="fw-bot"><LengthInput id="fw-bot" value={cab.overrides?.bottomRailWidth ?? null} allowAuto placeholder={fmt(settings.bottomRailWidth)} onChange={(v) => ov('bottomRailWidth', v)} /></Field>
      </div>
    </details>
  );
}

/** What goes in an appliance row: the kind, its size and clearances, and sizing the opening to it. */
function ApplianceEditor({ a, openingH, problems, onChange }: { a: Appliance; openingH: number; problems: string[]; onChange: (a: Appliance, height?: number) => void }) {
  const put = (patch: Partial<Appliance>) => onChange({ ...a, ...patch });
  // Typing a size of your own means it's no longer the picked model's
  const len = (k: 'w' | 'h' | 'd' | 'side' | 'top' | 'back', label: string) => (
    <Field label={label} htmlFor={`ap-${k}`}><LengthInput id={`ap-${k}`} value={a[k]} onChange={(v) => put({ [k]: v ?? 0, source: undefined })} /></Field>
  );
  const fit = openingFor(a);
  return (
    <div className="appliance-ed">
      <div className="grid2">
        <Field label="Appliance" htmlFor="ap-kind">
          <select id="ap-kind" value={a.kind} onChange={(e) => { const n = newAppliance(e.target.value as ApplianceKind); onChange({ ...n, model: a.model }, openingFor(n)); }}>
            {(Object.keys(applianceKinds) as ApplianceKind[]).filter((k) => k !== 'masonry').map((k) => <option key={k} value={k}>{applianceKinds[k].label}</option>)}
          </select>
        </Field>
        <Field label="Make & model" htmlFor="ap-model"><input id="ap-model" value={a.model ?? ''} placeholder="From the spec sheet" onChange={(e) => put({ model: e.target.value || undefined })} /></Field>
      </div>
      <Field label="Common sizes" htmlFor="ap-preset">
        <select id="ap-preset" value="" onChange={(e) => {
          const pr = appliancePresets[Number(e.target.value)];
          if (pr) { const n: Appliance = { kind: pr.kind, model: pr.model, source: pr.note, ...pr.size }; onChange(n, openingFor(n)); }
        }}>
          <option value="">Pick a size to fill these in…</option>
          {appliancePresets.map((pr, i) => pr.kind === a.kind ? <option key={i} value={i}>{pr.label}</option> : null)}
        </select>
      </Field>
      {a.source && <p className="hint">{a.source}.</p>}
      <div className="grid3">
        {len('w', 'Width')}{len('h', 'Height')}{len('d', 'Depth')}
        {len('side', 'Clear each side')}{len('top', 'Clear above')}{len('back', 'Clear behind')}
      </div>
      <div className="grid2">
        <Field label="Sits" htmlFor="ap-mount">
          <select id="ap-mount" value={a.mount} onChange={(e) => put({ mount: e.target.value as Appliance['mount'] })}>
            <option value="shelf">Back on an open shelf</option>
            <option value="flush">Flush, face or trim at the face frame</option>
          </select>
        </Field>
        {Math.abs(openingH - fit) > 0.01 && <button className="mini" style={{ alignSelf: 'end' }} onClick={() => onChange(a, fit)}>Size the opening to it ({fmt(fit)} high)</button>}
      </div>
      <ModelField a={a} onChange={(n) => onChange(n, n.h !== a.h || n.top !== a.top ? openingFor(n) : undefined)} />
      <p className="hint">{applianceKinds[a.kind].note}. Sizes are typical until you have the spec sheet.</p>
      {problems.map((p) => <p key={p} className="warn">{p}</p>)}
    </div>
  );
}

/** A fireplace surround: the firebox and its opening, legs, frieze, shelf, corbels and pediment. */
function MantelSection({ cab, set }: { cab: Cabinet; set: (patch: Partial<Cabinet>) => void }) {
  const m = mantelOf(cab);
  const project = useStore((s) => s.project);
  const jobPilaster = project.cabinets.find((c) => c.kind === 'pilaster' && c.pilaster);
  const pilBuild = m.legs === 'pilaster' && m.legBuild === 'pilaster';
  // The ceiling trim: the underside of the coffered ceiling's perimeter fascia, or the ceiling
  const ceil = cofferOf(project);
  const trimY = project.room.height - (ceil.on && ceil.perimeter ? ceil.drop : 0);
  const soffitW = ceil.on && ceil.perimeter ? perimOf(ceil, cab.wall) : 0;
  const legW = legWidth(cab, m);
  // Changing the opening keeps the legs the same width, so the overall width follows
  // Sized from the insert out: the legs keep their width and the frieze its height, so changing the
  // opening (or the facing, or how high it sits) moves the overall width and the shelf with it
  const frieze = friezeHeight(cab, m);
  const put = (patch: Partial<MantelSpec>, keepLegs = true) => {
    const next = { ...m, ...patch };
    if (!keepLegs) { set({ mantel: next }); return; }
    const width = widthFor(next, legW);
    // Grow or shrink about its center, so it stays where it was placed (centered between the doors)
    set({ mantel: next, width, offset: cab.offset + (cab.width - width) / 2, height: shelfFor(next, frieze) });
  };
  const len = (k: 'hearthFront' | 'hearthSide' | 'hearthThickness' | 'openingW' | 'openingH' | 'openingY' | 'margin' | 'legProud' | 'plinth' | 'capital' | 'blockProud' | 'shelfThickness' | 'shelfDepth' | 'shelfOverhang' | 'corbelW' | 'corbelH' | 'pedimentH', label: string) => (
    <Field label={label} htmlFor={`mt-${k}`}><LengthInput id={`mt-${k}`} value={m[k]} onChange={(v) => put({ [k]: v ?? 0 })} /></Field>
  );
  const fires = appliancePresets.filter((pr) => pr.kind === 'fireplace' || pr.kind === 'gasInsert');
  const setFuel = (fuel: Fuel) => {
    if (fuel === 'wood') put({ fuel, install: 'masonry', margin: Math.max(m.margin, 6), openingY: 0 });
    else put({ fuel, margin: 0, insert: m.insert && (fuel === 'gas') === (m.insert.kind === 'gasInsert') ? m.insert : { kind: fuel === 'gas' ? 'gasInsert' : 'fireplace', ...applianceKinds[fuel === 'gas' ? 'gasInsert' : 'fireplace'].size } });
  };
  const clear = mantelClearances(cab);
  return (
    <>
      <Section title="Firebox">
        <div className="grid2">
          <Field label="Firebox" htmlFor="mt-fuel">
            <select id="mt-fuel" value={m.fuel} onChange={(e) => setFuel(e.target.value as Fuel)}>
              {(Object.keys(fuelLabel) as Fuel[]).map((f) => <option key={f} value={f}>{fuelLabel[f]}</option>)}
            </select>
          </Field>
          {m.fuel !== 'wood' && (
            <Field label="Common inserts" htmlFor="mt-insert">
              <select id="mt-insert" value="" onChange={(e) => {
                const pr = fires[Number(e.target.value)];
                if (pr) put({ fuel: pr.kind === 'gasInsert' ? 'gas' : 'electric', openingW: pr.size.w, openingH: pr.size.h, insert: { kind: pr.kind, model: pr.model, source: pr.note, ...pr.size } });
              }}>
                <option value="">Pick one to size the opening…</option>
                {fires.map((pr, i) => <option key={i} value={i}>{pr.label}</option>)}
              </select>
            </Field>
          )}
        </div>
        {m.fuel !== 'wood' && m.insert && (
          <div className="grid3">
            <Field label="Insert model" htmlFor="mt-model"><input id="mt-model" value={m.insert.model ?? ''} placeholder="From the manual" onChange={(e) => put({ insert: { ...m.insert!, model: e.target.value || undefined } })} /></Field>
            <Field label="Insert depth" htmlFor="mt-idepth"><LengthInput id="mt-idepth" value={m.insert.d} onChange={(v) => put({ insert: { ...m.insert!, d: v ?? 0, source: undefined } })} /></Field>
          </div>
        )}
        {m.insert?.source && m.fuel !== 'wood' && <p className="hint">{m.insert.source}.</p>}
        {m.fuel !== 'wood' && m.insert && <ModelField a={m.insert} onChange={(n) => put(n.w !== m.insert!.w || n.h !== m.insert!.h ? { insert: n, openingW: n.w, openingH: n.h } : { insert: n })} />}
        <div className="grid3">
          {len('openingW', 'Opening width')}
          {len('openingH', 'Opening height')}
          {len('openingY', 'Off the floor')}
          {len('margin', m.fuel === 'wood' ? 'Facing to surround' : 'Gap to surround')}
          <Field label="Frieze height" htmlFor="mt-frieze"><LengthInput id="mt-frieze" value={frieze} onChange={(v) => set({ height: shelfFor(m, v ?? 0) })} /></Field>
        </div>
        <p className="hint">Worked out from the insert: {fmt(m.openingW)} opening + {fmt(m.margin)} facing each side + {fmt(legW)} legs = <b>{fmt(cab.width)} wide</b>; shelf top at <b>{fmt(cab.height)}</b> ({fmt(m.openingY)} off the floor + {fmt(m.openingH)} opening + {fmt(m.margin)} facing + {fmt(frieze)} frieze + {fmt(m.shelfThickness)} shelf).{m.insert?.top ? ` The manual wants ${fmt(m.insert.top)} clear above the insert${m.margin < m.insert.top ? ': raise the facing gap to that' : ''}.` : ''}</p>
        {m.fuel !== 'electric' && (
          <Field label="Fireplace" htmlFor="mt-install">
            <select id="mt-install" value={m.install} onChange={(e) => put({ install: e.target.value as MantelSpec['install'] })}>
              <option value="masonry">{m.fuel === 'gas' ? 'Insert in an existing masonry fireplace' : 'Masonry fireplace'}</option>
              <option value="factory">{m.fuel === 'gas' ? 'Direct-vent / zero-clearance gas fireplace' : 'Factory-built (listed) fireplace'}</option>
            </select>
          </Field>
        )}
        {usesMasonryRules(m) && (
          <>
            <div className="grid3">
              {len('hearthFront', 'Hearth, in front')}
              {len('hearthSide', 'Hearth, past each side')}
              {len('hearthThickness', 'Hearth thickness')}
            </div>
            <p className="hint">Needed: {(() => { const h = hearthRequired(m); return `${fmt(h.front)} in front and ${fmt(h.side)} past each side${h.big ? ' (opening is 6 sq ft or more)' : ''}, 2" thick`; })()}.</p>
          </>
        )}
        {usesListing(m) && (
          <details className="overrides" open={needsManualChart(m)}>
            <summary>Mantel clearances from the manual{needsManualChart(m) && <span className="badge-on">not entered</span>}</summary>
            <p className="hint">Copy these from the {m.fuel === 'wood' ? 'fireplace' : 'insert'}'s installation manual. Each row: trim and mantel at least this far above the opening top can project up to this much.</p>
            <div className="grid2">
              <Field label="Trim beside the opening" htmlFor="mt-side"><LengthInput id="mt-side" value={m.manual.sideGap} onChange={(v) => put({ manual: { ...m.manual, sideGap: v ?? 0 } })} /></Field>
            </div>
            {m.manual.rows.map((r, i) => (
              <div key={i} className="grid3">
                <Field label="At least above opening" htmlFor={`mt-r${i}a`}><LengthInput id={`mt-r${i}a`} value={r.above} onChange={(v) => put({ manual: { ...m.manual, rows: m.manual.rows.map((x, j) => (j === i ? { ...x, above: v ?? 0 } : x)) } })} /></Field>
                <Field label="Projects up to" htmlFor={`mt-r${i}d`}><LengthInput id={`mt-r${i}d`} value={r.maxDepth} onChange={(v) => put({ manual: { ...m.manual, rows: m.manual.rows.map((x, j) => (j === i ? { ...x, maxDepth: v ?? 0 } : x)) } })} /></Field>
                <button className="mini" style={{ alignSelf: 'end' }} onClick={() => put({ manual: { ...m.manual, rows: m.manual.rows.filter((_, j) => j !== i) } })}>Remove</button>
              </div>
            ))}
            <button className="mini" onClick={() => put({ manual: { ...m.manual, rows: [...m.manual.rows, { above: 12, maxDepth: 2 }] } })}>Add a row from the chart</button>
          </details>
        )}
        {clear.map((w) => <p key={w} className="warn">{w}</p>)}
        <details className="overrides">
          <summary>Code basis</summary>
          <ul className="hint">{mantelCodeBasis(m).map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="hint">Checked against the 2021 IRC as adopted in Massachusetts (780 CMR 51.00, 10th edition). The building inspector's reading governs.</p>
        </details>
      </Section>
      <Section title="Legs & shelf">
        <div className="grid3">
          <Field label="Legs" htmlFor="mt-legs">
            <select id="mt-legs" value={m.legs} onChange={(e) => put({ legs: e.target.value as MantelSpec['legs'] })}>
              <option value="pilaster">Pilasters, proud of the frieze</option>
              <option value="flat">Flat legs</option>
              <option value="none">No legs (shelf only)</option>
            </select>
          </Field>
          {m.legs !== 'none' && <Field label="Leg width" htmlFor="mt-legw"><LengthInput id="mt-legw" value={legW} onChange={(v) => { const width = widthFor(m, v ?? 0); set({ width, offset: cab.offset + (cab.width - width) / 2 }); }} /></Field>}
          {m.legs === 'pilaster' && len('legProud', 'Proud of frieze')}
          {m.legs === 'pilaster' && (
            <Field label="Built as" htmlFor="mt-build">
              <select id="mt-build" value={m.legBuild} onChange={(e) => {
                const legBuild = e.target.value as MantelSpec['legBuild'];
                // Same build as the job's pilasters, when there are some
                const like = jobPilaster?.pilaster;
                put({ legBuild, ...(legBuild === 'pilaster' && like && !Object.keys(m.pilaster).length ? { pilaster: { ...like, breaks: [] } } : {}) });
              }}>
                <option value="boxed">Boxed legs</option>
                <option value="pilaster">{jobPilaster ? `Like the ${jobPilaster.name} pilasters` : 'Frame-and-panel pilasters'}</option>
              </select>
            </Field>
          )}
          {m.legs !== 'none' && !pilBuild && len('plinth', 'Plinth height')}
          {m.legs !== 'none' && !pilBuild && len('capital', 'Capital height')}
          {m.legs !== 'none' && !pilBuild && len('blockProud', 'Blocks proud')}
          {pilBuild && (['plinth', 'capital', 'stile', 'rail'] as const).map((k) => (
            <Field key={k} label={{ plinth: 'Plinth (0 = none)', capital: 'Capital height', stile: 'Pilaster stiles', rail: 'Pilaster rails' }[k]} htmlFor={`mt-p-${k}`}>
              <LengthInput id={`mt-p-${k}`} value={m.pilaster[k] ?? defaultPilaster[k]} onChange={(v) => put({ pilaster: { ...m.pilaster, [k]: v ?? 0 } })} />
            </Field>
          ))}
          {m.legs !== 'none' && (
            <Field label="Frieze" htmlFor="mt-frieze-build">
              <select id="mt-frieze-build" value={m.frieze ?? 'board'} onChange={(e) => put({ frieze: e.target.value as MantelSpec['frieze'] })}>
                <option value="board">Plain board</option>
                <option value="panel">Flat panel breastboard, like the legs</option>
              </select>
            </Field>
          )}
          {len('shelfThickness', 'Shelf thickness')}
          {len('shelfDepth', 'Shelf depth')}
          {len('shelfOverhang', 'Shelf past legs')}
        </div>
        {pilBuild && (
          <MoldSlot kind="panel" label="Neck moulding on the legs" num={m.neckMold} species={useStore.getState().project.settings.moldSpecies} onChange={(n) => put({ neckMold: n })} />
        )}
        {pilBuild && m.neckMold && <p className="hint">It wraps each leg where its panel breaks{m.frieze === 'panel' ? ', level with the bottom of the frieze panel' : ', just above the bottom of the frieze'}.</p>}
        {(() => { const bed = profileByNum(cab.crown); const need = cab.depth + (m.legs === 'pilaster' ? m.legProud : 0) + (bed ? mountShape(bed).depth : 0) + 0.75;
          return bed && Math.abs(m.shelfDepth - need) > 0.06 ? <p className="hint">Deep enough for the bed moulding with a 3/4" nosing: {fmt(need)}. <button className="link-btn" onClick={() => put({ shelfDepth: Math.round(need * 16) / 16 })}>Use {fmt(Math.round(need * 16) / 16)}</button></p> : null; })()}
        <p className="hint">Width is the outside of the legs; height is the top of the shelf; depth is the wall to the frieze face.</p>
      </Section>
      <Section title="Chimney & full height">
        <label className="chk-row"><input type="checkbox" checked={m.chimney} onChange={(e) => put({ chimney: e.target.checked })} /> Faux chimney behind it, framed out to the frieze ({fmt(cab.depth - m.stock)} from the wall)</label>
        {m.chimney && soffitW > 0 && Math.abs(cab.depth - soffitW) > 0.01 && (
          <p className="hint">The ceiling soffit on this wall is {fmt(soffitW)} wide. <button className="link-btn" onClick={() => set({ depth: soffitW })}>Bring the frieze out to it</button> so the chimney lines up with the fascia.</p>
        )}
        <label className="chk-row"><input type="checkbox" checked={m.upper.on} onChange={(e) => put({ upper: { ...m.upper, on: e.target.checked, top: m.upper.top > cab.height ? m.upper.top : trimY } })} /> Full height above the shelf: pilasters over the legs</label>
        {m.upper.on && (
          <Field label="Between the upper pilasters" htmlFor="mt-ubetween">
            <select id="mt-ubetween" value={m.upper.between ?? 'panel'} onChange={(e) => put({ upper: { ...m.upper, between: e.target.value as 'panel' | 'wall' } })}>
              <option value="panel">A frame and panel</option>
              <option value="wall">Wall, painted the wall color</option>
            </select>
          </Field>
        )}
        {m.upper.on && (
          <div className="grid3">
            <Field label="Up to" htmlFor="mt-utop"><LengthInput id="mt-utop" value={m.upper.top} onChange={(v) => put({ upper: { ...m.upper, top: v ?? 0 } })} /></Field>
            <Field label="Pilaster base" htmlFor="mt-uplinth"><LengthInput id="mt-uplinth" value={m.upper.plinth} onChange={(v) => put({ upper: { ...m.upper, plinth: v ?? 0 } })} /></Field>
            {(m.upper.between ?? 'panel') === 'panel' && <Field label="Panel stiles" htmlFor="mt-ust"><LengthInput id="mt-ust" value={m.upper.frameStile} onChange={(v) => put({ upper: { ...m.upper, frameStile: v ?? 3 } })} /></Field>}
            {(m.upper.between ?? 'panel') === 'panel' && <Field label="Panel rails" htmlFor="mt-url"><LengthInput id="mt-url" value={m.upper.frameRail} onChange={(v) => put({ upper: { ...m.upper, frameRail: v ?? 3.5 } })} /></Field>}
            <Field label="Step back from the legs" htmlFor="mt-usb"><LengthInput id="mt-usb" value={m.upper.setback ?? 0} onChange={(v) => put({ upper: { ...m.upper, setback: v ?? 0 } })} /></Field>
          </div>
        )}
        {m.upper.on && (
          <MoldSlot kind="crown" label="Cap on the upper pilasters" num={m.upper.capMold} species={useStore.getState().project.settings.moldSpecies} onChange={(n) => put({ upper: { ...m.upper, capMold: n } })} />
        )}
        {m.upper.on && Math.abs(m.upper.top - trimY) > 0.01 && <p className="hint">The ceiling trim is at {fmt(trimY)}. <button className="link-btn" onClick={() => put({ upper: { ...m.upper, top: trimY } })}>Run it up to there</button></p>}
      </Section>
      <Section title="Base wrap">
        <div className="grid3">
          <Field label="Baseboard" htmlFor="mt-bh"><LengthInput id="mt-bh" value={m.baseH} onChange={(v) => put({ baseH: v ?? 0 })} /></Field>
          <Field label="Base cap" htmlFor="mt-bch"><LengthInput id="mt-bch" value={m.baseCapH} onChange={(v) => put({ baseCapH: v ?? 0 })} /></Field>
          <Field label="Thickness" htmlFor="mt-bt"><LengthInput id="mt-bt" value={m.baseT} onChange={(v) => put({ baseT: v ?? 0.75 })} /></Field>
        </div>
        <MoldSlot kind="baseMold" label="Base cap profile (blank: a square cap)" num={m.baseCapMold} species={useStore.getState().project.settings.moldSpecies} onChange={(n) => put({ baseCapMold: n })}
          extra={m.baseCapMold && <button className="mini" onClick={() => put({ baseCapMold: undefined })}>Remove</button>} />
        {(m.baseCapH > 0 || !!m.baseCapMold) && <label className="chk-row"><input type="checkbox" checked={m.baseCapAcross !== false} onChange={(e) => put({ baseCapAcross: e.target.checked })} /> Base cap runs across under the opening too (off: it wraps the legs and stops)</label>}
        <p className="hint">The room's baseboard, wrapped around the chimney sides, the plinths and across the front. 0 = none.</p>
      </Section>
      <Section title="Corbels & pediment">
        <div className="grid3">
          <Field label="Corbels" htmlFor="mt-corbels">
            <select id="mt-corbels" value={m.corbels} onChange={(e) => put({ corbels: Number(e.target.value) as MantelSpec['corbels'] })}>
              <option value={0}>None</option>
              <option value={2}>2, one on each leg</option>
              <option value={4}>4, two on each leg</option>
            </select>
          </Field>
          {m.corbels > 0 && (
            <Field label="Corbel" htmlFor="mt-corbel-code">
              <select id="mt-corbel-code" value={m.corbelPart ? `part:${m.corbelPart.id}` : m.corbelCode ?? ''} onChange={(e) => { const v = e.target.value; const part = v.startsWith('part:') ? (useShop.getState().parts[v.slice(5)] ?? (m.corbelPart?.id === v.slice(5) ? m.corbelPart : undefined)) : undefined; put({ corbelPart: part, corbelCode: part ? undefined : v || undefined }); }}>
                <option value="">Shop-made, to the size below</option>
                <CustomPartOptions current={m.corbelPart} />
                <optgroup label="Next Day">{corbelCatalog.map((k) => <option key={k.code} value={k.code}>{corbelLabel(k)}</option>)}</optgroup>
              </select>
            </Field>
          )}
          {m.corbels > 0 && !m.corbelCode && !m.corbelPart && len('corbelW', 'Corbel width')}
          {m.corbels > 0 && !m.corbelCode && !m.corbelPart && len('corbelH', 'Corbel height')}
          {m.corbels > 0 && m.corbelPart && <p className="hint">{m.corbelPart.name} from your parts library: {inches(partSize(m.corbelPart).h)} H × {inches(partSize(m.corbelPart).w)} D × {inches(m.corbelPart.thickness)}. Change its shape in the Part builder.</p>}
          {m.corbels > 0 && m.corbelCode && corbelByCode(m.corbelCode) && <p className="hint"><a href={corbelByCode(m.corbelCode)!.url} target="_blank" rel="noreferrer">See it on nextdaymoulding.com</a>. Its depth is fit to the shelf.</p>}
          <Field label="Pediment" htmlFor="mt-ped">
            <select id="mt-ped" value={m.pediment} onChange={(e) => put({ pediment: e.target.value as MantelSpec['pediment'] })}>
              <option value="none">None</option>
              <option value="triangle">Triangle</option>
              <option value="arch">Arched</option>
            </select>
          </Field>
          {m.pediment !== 'none' && len('pedimentH', 'Pediment height')}
        </div>
        <Field label="Made from" htmlFor="mt-sp"><select id="mt-sp" value={m.species} onChange={(e) => put({ species: e.target.value || 'Poplar' })}>{[...new Set([m.species, ...lumberNames(), 'MDF'])].map((x) => <option key={x}>{x}</option>)}</select></Field>
      </Section>
    </>
  );
}

/** Fit a cabinet into its stretch of wall, or make its whole run equal widths, instead of working the numbers out. */
function FitButtons({ cab }: { cab: Cabinet }) {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  if (cab.corner || cab.kind === 'shelf' || cab.island) return null;
  const { room, cabinets, settings } = project;
  const same = (a: Pick<Cabinet, 'offset' | 'width'>) => Math.abs(a.width - cab.width) < 1 / 32 && Math.abs(a.offset - cab.offset) < 1 / 32;
  // A locked width isn't filled out; a run with a locked width is fitted from the group panel (Arrange), which keeps it
  const fills = (cab.locks?.width ? [] : (['right', 'left', 'both'] as const)).map((side) => ({ side, to: fillSpan(room, cabinets, cab, settings, side) }))
    .filter((f, i, all) => f.to.width >= 6 && !same(f.to) && all.findIndex((g) => Math.abs(g.to.width - f.to.width) < 1 / 32 && Math.abs(g.to.offset - f.to.offset) < 1 / 32) === i);
  const run = runOf(cabinets, cab);
  const even = run.length > 1 && !run.some((r) => r.locks?.width) ? evenRun(room, cabinets, cab, settings) : null;
  const evenW = even ? [...new Set(run.map((r) => fmt(even.get(r.id)!.width)))] : [];
  const evenChanges = even && run.some((r) => { const n = even.get(r.id)!; return Math.abs(n.width - r.width) > 1 / 32 || Math.abs(n.offset - r.offset) > 1 / 32; });
  const apply = (moves: Map<string, Pick<Cabinet, 'offset' | 'width'>>) => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (moves.has(c.id) ? { ...c, ...moves.get(c.id)! } : c)) }));
  const label = { right: 'Fill to the right', left: 'Fill to the left', both: 'Fill the space' };
  if (!fills.length && !evenChanges) return null;
  return (
    <div className="order-actions" style={{ marginTop: 6 }}>
      {fills.map((f) => (
        <button key={f.side} className="mini" title="Widen or narrow it to meet the cabinet or wall beside it, end panels counted" onClick={() => apply(new Map([[cab.id, f.to]]))}>
          {label[f.side]}: {fmt(f.to.width)} wide
        </button>
      ))}
      {evenChanges && (
        <button className="mini" title={`${run.map((r) => r.name).join(', ')}: equal widths filling the wall between whatever bounds the run; anything between them (pilasters) keeps its width`} onClick={() => apply(even!)}>
          Make the {run.length} {cab.kind === 'wall' ? 'uppers' : cab.kind === 'base' ? 'bases' : 'cabinets'} in this run equal: {evenW.join(' / ')}
        </button>
      )}
    </div>
  );
}

/** Open this cabinet's doors and drawers in the 3D view, to show what's inside. */
function OpenButton({ id }: { id: string }) {
  const open = useNav((n) => isOpenIn(n, id));
  return <button title="Swing its doors open and pull its drawers out in the 3D view" onClick={() => { useStore.getState().setView('3d'); useNav.getState().toggleOpen(id); }}>{open ? 'Close doors' : 'Open doors'}</button>;
}

function SubCrownOnTop({ cab }: { cab: Cabinet }) {
  const settings = useStore((s) => s.project.settings);
  const commit = useStore((s) => s.commit);
  const [exposed, setExposed] = useState(1.5);
  const p = profileByNum(cab.crown);
  if (!p) return null;
  const next = subCrownOnTop(cab, settings, exposed);
  const L = crownLayout(cab, settings);
  const already = next && Math.abs((cab.crownBuild?.subCrown ?? 0) - next.crownBuild!.subCrown) < 1e-3 && Math.abs((cab.crownBuild?.rise ?? 0) - next.crownBuild!.rise) < 1e-3;
  const apply = (all: boolean) => commit((pr) => ({ ...pr, cabinets: pr.cabinets.map((c) => {
    if (all ? !(c.wall === cab.wall && c.kind === cab.kind && c.crown) : c.id !== cab.id) return c;
    const n = subCrownOnTop(c, pr.settings, exposed);
    return n ? { ...c, ...n } : c;
  }) }));
  return (
    <div className="subcrown-top">
      <h4>Sub-crown on top of the case</h4>
      <div className="grid3">
        <Field label="Showing under the crown" htmlFor="sc-exp"><LengthInput id="sc-exp" value={exposed} min={0.25} onChange={(v) => v && setExposed(v)} /></Field>
      </div>
      {next && !already && (
        <div className="order-actions">
          <button className="mini" onClick={() => apply(false)}>Build it on {cab.name}</button>
          <button className="mini" onClick={() => apply(true)}>Every {cab.kind === 'wall' ? 'upper' : cab.kind} with crown on this wall</button>
        </div>
      )}
      {already && <p className="ok">Built: {fmt(next!.crownBuild!.subCrown)} sub-crown on top of the case, {fmt(exposed)} showing under the crown.</p>}
      {!already && <p className="hint">A {fmt((next?.crownBuild?.subCrown) ?? 0)} flat sub-crown ({fmt((next?.crownBuild?.subCrown ?? exposed) - exposed)} crown + {fmt(exposed)} showing) stands on the case top, so the face frame’s whole top rail still shows below it. The crown stays where it is now (top {fmt(cab.elevation + L.top)} off the floor); the case gets {fmt(Math.max(0, cab.height - (next?.height ?? cab.height)))} shorter to make room, and its openings shrink with it.</p>}
    </div>
  );
}

/** The shop's own parts, as choices in a corbel picker (and the one in use, even if it's left the library). */
function CustomPartOptions({ current }: { current?: CustomPart }) {
  const lib = useShop((s) => s.parts);
  const list = Object.values(lib).filter((p) => p.kind !== 'moulding').sort((a, b) => a.name.localeCompare(b.name));
  if (current && !lib[current.id]) list.unshift(current);
  if (!list.length) return null;
  return <optgroup label="Your parts (Part builder)">{list.map((p) => <option key={p.id} value={`part:${p.id}`}>{p.name}: {inches(partSize(p).h)} H × {inches(partSize(p).w)} D × {inches(p.thickness)}</option>)}</optgroup>;
}

/** Save this cabinet to the shop's own catalog ("My cabinets" under Cabinets), to drop into later jobs. */
function SaveToMine({ cab }: { cab: Cabinet }) {
  const mine = useShop((s) => s.cabinets);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const start = () => { setName(`${cab.kind[0].toUpperCase()}${cab.kind.slice(1)} ${fmt(cab.width)} wide`); setMsg(''); setOpen(true); };
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    const same = Object.values(mine).find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (same && !(await askConfirm(`Replace “${same.name}” in My cabinets with this one?`, 'Replace'))) return;
    await saveCabinet({ id: same?.id ?? uid('mycab'), name: n, cab: JSON.parse(JSON.stringify(cab)), updatedAt: Date.now() });
    setOpen(false);
    setMsg(`Saved as “${n}”. Find it in the Library under My cabinets.`);
  };
  return (
    <div className="save-mine">
      {!open && <button className="mini" onClick={start}>Save to My cabinets</button>}
      {open && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <input id="mine-name" aria-label="Name in My cabinets" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="mini primary" type="submit">Save</button>
          <button className="mini" type="button" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      )}
      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}
