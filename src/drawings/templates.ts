// Reusable drawing templates (D6): how the owner likes a set to come out, saved once in the shop's
// library and applied to any job instead of setting the same options every time. A template holds
// the paper size, which optional sheets a customer set includes, the title block's company lines and
// logo, standard notes, installation notes, and (for furniture engineering sets) the disclaimer.
// Applying one writes those choices onto the job's drawing settings, so the drawings, revisions,
// dimension edits, QA and scale checks work exactly as before: nothing about the drawing itself changes.
import type { DrawingSettings } from './sheets';
import type { Project } from '../model/types';
import { uid } from '../model/defaults';

/** Optional sheets of the customer set that a template can leave out. */
export type OptionalSheet = 'ceiling' | 'iso' | 'pictures' | 'door' | 'profiles' | 'lighting';
export const optionalSheetLabel: Record<OptionalSheet, string> = { ceiling: 'Ceiling plan', iso: '3D drawings of each wall', pictures: '3D views and renderings', door: 'Door style', profiles: 'Moulding and beadboard profiles', lighting: 'Cabinet lighting spec' };

export interface DrawingTemplate {
  id: string;
  name: string;
  /** Used for a job that hasn't chosen one. */
  isDefault?: boolean;
  paper: DrawingSettings['paper'];
  /** Customer set sheets left out. */
  omit?: OptionalSheet[];
  /** Title block: the company lines under the logo (address, phone, licenses), and whether the logo shows. */
  titleCompany?: string[];
  noLogo?: boolean;
  /** Standard notes, put on the cover before the job's own notes. */
  stdNotes?: string;
  /** Standard installation notes, on the install set's first sheet. */
  installNotes?: string;
  /** The disclaimer on furniture engineering sets (it can be added to, not removed: the engineering note always stays). */
  disclaimer?: string;
  updatedAt: number;
}

export const newTemplate = (name: string, from?: Partial<DrawingSettings>): DrawingTemplate => ({
  id: uid('dtpl'), name, paper: from?.paper ?? 'tabloid',
  ...(from?.omit?.length ? { omit: from.omit } : {}), ...(from?.titleCompany ? { titleCompany: from.titleCompany } : {}), ...(from?.noLogo ? { noLogo: true } : {}),
  ...(from?.stdNotes ? { stdNotes: from.stdNotes } : {}), ...(from?.installNotes ? { installNotes: from.installNotes } : {}), ...(from?.disclaimer ? { disclaimer: from.disclaimer } : {}), updatedAt: Date.now(),
});

/** The job's drawing settings with a template's choices (the job's own revisions, edits and notes kept). */
export function applyTemplate(p: Project, t: DrawingTemplate): Project {
  const d = p.drawings ?? {};
  return { ...p, drawings: { ...d, paper: t.paper, omit: t.omit ?? [], titleCompany: t.titleCompany, noLogo: !!t.noLogo, stdNotes: t.stdNotes ?? '', installNotes: t.installNotes ?? '', ...(t.disclaimer ? { disclaimer: t.disclaimer } : {}), template: { id: t.id, name: t.name, at: Date.now() } } };
}

/** A job that hasn't chosen a template takes the default one, once. */
export function withDefaultTemplate(p: Project, list: DrawingTemplate[]): Project {
  if (p.drawings?.template) return p;
  const def = list.find((t) => t.isDefault);
  return def ? applyTemplate(p, def) : p;
}
