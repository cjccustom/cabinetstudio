// The drawings a customer presentation carries, one place for the app and the review package: each
// design's wall elevations (customer mode: the look and layout, no shop detail), and each furniture
// piece drawn front and side with its overall size, as the proposal draws it.
import type { Project } from '../model/types';
import type { CustomerPresentation } from '../model/presentation';
import { withAlt } from '../model/presentation';
import { wallElevation } from './views';
import { wallNames, wallOrder } from '../model/layout';
import { pieceDrawingSvg, proposalPieces } from './pieceViews';

export interface PresentationDrawing { name: string; svg: string; /** Which design it belongs to. */ altId: string; kind: 'elevation' | 'piece' }

export function presentationDrawings(p: Project, d: CustomerPresentation): PresentationDrawing[] {
  const many = d.alternatives.length > 1;
  return d.alternatives.flatMap((a) => {
    const q = withAlt(p, a.id);
    const walls = wallOrder.filter((w) => q.cabinets.some((c) => c.wall === w)).map((w): PresentationDrawing => ({ altId: a.id, kind: 'elevation', name: `${many ? `${a.name}: ` : ''}${wallNames[w]}`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" width="100%" class="dwg" font-family="Helvetica, Arial, sans-serif">${wallElevation(q, w, { x: 0.2, y: 0.2, w: 9.6, h: 5.6 }, 'customer').svg}</svg>` }));
    const pieces = proposalPieces(q).map((pc): PresentationDrawing => ({ altId: a.id, kind: 'piece', name: `${many ? `${a.name}: ` : ''}${pc.name} · ${pc.size}`, svg: pieceDrawingSvg(pc) }));
    return [...walls, ...pieces];
  });
}
