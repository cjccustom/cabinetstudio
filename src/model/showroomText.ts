// Starting text for the client page's care and warranty notes: the owner edits it before it's sent,
// and checks it against the shop's own terms and conditions (which govern).

export const DEFAULT_CARE = `Wipe surfaces with a soft cloth, lightly damp with water or a mild soap; dry them right away. Avoid ammonia, bleach, abrasive pads and silicone polishes.

Wipe up water and spills promptly, especially around the sink and dishwasher. Let the dishwasher cool before opening it fully, so steam doesn't rise onto the cabinets.

Wood moves with the seasons. Keep the house between about 35% and 55% relative humidity; hairline lines at painted joints in winter are normal movement, not a defect.

Hinges and drawer slides are adjustable. If a door or drawer front drifts out of line, call us and we'll adjust it.`;

export const DEFAULT_WARRANTY = `Our workmanship is warranted as set out in the terms and conditions you signed; this summary doesn't change them.

Hardware (hinges, slides) carries its manufacturer's warranty; we'll replace a failed piece we installed.

Not covered: damage from water, misuse, or extreme humidity or heat; normal wear; normal seasonal movement of wood and the paint lines it can cause; changes to color with age and light.

To make a claim, contact CJC Custom Carpentry with photos; we'll arrange a visit.`;

export const DEFAULT_CARE_FURNITURE = `Dust with a soft, dry cloth. Wipe spills right away with a cloth barely damp with water, and dry the surface. Avoid ammonia, bleach, silicone polishes and abrasive pads.

Use coasters under glasses and trivets under hot dishes. Lift objects rather than sliding them across the top.

Solid wood moves with the seasons. Keep the room between about 35% and 55% relative humidity, and away from radiators, heat vents and long hours of direct sun, which also changes the wood’s color over time. A top is attached so it can move; small seasonal changes in fit are normal.

If a joint loosens or a finish wears, call us: an oil finish can be renewed, and a lacquer finish can be repaired.`;

/** The care text and its heading for the work on a job: cabinetry, furniture, or both. */
export function careFor(p: { cabinets?: unknown[]; rooms?: { cabinets?: unknown[] }[]; furniture?: unknown[]; beds?: unknown[]; cases?: unknown[] }): { heading: string; care: string } {
  const cab = (p.cabinets?.length ?? 0) + (p.rooms ?? []).reduce((t, r) => t + (r.cabinets?.length ?? 0), 0) > 0;
  const furn = (p.furniture?.length ?? 0) + (p.beds?.length ?? 0) + (p.cases?.length ?? 0) > 0;
  if (cab && furn) return { heading: 'your cabinetry and furniture', care: `Cabinetry\n\n${DEFAULT_CARE}\n\nFurniture\n\n${DEFAULT_CARE_FURNITURE}` };
  return furn ? { heading: 'your furniture', care: DEFAULT_CARE_FURNITURE } : { heading: 'your cabinetry', care: DEFAULT_CARE };
}
