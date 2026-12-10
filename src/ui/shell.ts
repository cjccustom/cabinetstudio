// The five workspaces and their stages (CS-654, owner decision D1). Every screen the app had keeps its own
// mode; this groups them: a rail item per workspace, a stage tab per mode within it. Settings holds the shop
// standards and the device's layout.
import type { AppState } from '../store';

export type Mode = AppState['mode'];
export type WorkspaceId = 'home' | 'clients' | 'project' | 'shop' | 'business' | 'settings';

export interface Stage { mode: Mode; label: string; title: string }
export interface Workspace { id: WorkspaceId; label: string; title: string; stages: Stage[] }

export const workspaces: Workspace[] = [
  { id: 'home', label: 'Home', title: 'Home: today, the pipeline and the schedule (was Dashboard)', stages: [{ mode: 'dash', label: 'Home', title: 'Today, the pipeline and the schedule' }] },
  { id: 'clients', label: 'Clients', title: 'Clients: contacts, leads and their Dropbox folders', stages: [{ mode: 'clients', label: 'Clients', title: 'Contacts, leads and their Dropbox folders' }] },
  { id: 'project', label: 'Project', title: 'Project: design, estimate, drawings and the presentation of the job on screen', stages: [
    { mode: 'design', label: 'Design', title: 'The room and its cabinets in 3D, plan and elevation' },
    { mode: 'quote', label: 'Estimate', title: 'Pricing, labor, materials and the purchase agreement (was Quote)' },
    { mode: 'drawings', label: 'Drawings', title: 'Customer, shop and installation drawing sets' },
    { mode: 'render', label: 'Present', title: 'Pictures and the presentation for the customer (was Rendering)' },
    { mode: 'furniture', label: 'Furniture', title: 'Furniture builder: tables, beds and case pieces' },
    { mode: 'parts', label: 'Parts', title: 'Part builder: custom parts for the shop library' },
  ] },
  { id: 'shop', label: 'Shop', title: 'Shop: cut lists, orders, solid wood, and the job and clock', stages: [
    { mode: 'cutlist', label: 'Cut lists', title: 'Sheet cut list and layouts (was Sheet cutlist)' },
    { mode: 'orders', label: 'Orders', title: 'Release, doors and drawer fronts, drawer boxes, hardware, lighting, beadboard and mouldings for the job (was Design’s Orders tab)' },
    { mode: 'faceframe', label: 'Solid wood', title: 'Face frames, mouldings and solid-wood parts' },
    { mode: 'job', label: 'Job & clock', title: 'The job’s production and the shop clock' },
  ] },
  { id: 'business', label: 'Business', title: 'Business: money, costs and the books (read-only from QuickBooks)', stages: [
    { mode: 'money', label: 'Money', title: 'Payments, invoices and what’s owed' },
    { mode: 'biz', label: 'Planning & books', title: 'Financial baseline, expense review, bank rules, the shop and CNC, sales pipeline, orders (was Business)' },
  ] },
  { id: 'settings', label: 'Settings', title: 'Settings: shop standards and this device’s layout', stages: [{ mode: 'settings', label: 'Settings', title: 'Shop standards and layout' }] },
];

export const allModes: Mode[] = workspaces.flatMap((w) => w.stages.map((s) => s.mode));

export function workspaceOf(mode: Mode): Workspace {
  return workspaces.find((w) => w.stages.some((s) => s.mode === mode)) ?? workspaces[2];
}

/** Where a rail click goes: the stage last shown in that workspace, if it's still one of its stages. */
export function entryMode(ws: Workspace, last: Record<string, string>): Mode {
  const m = last[ws.id];
  return ws.stages.find((s) => s.mode === m)?.mode ?? ws.stages[0].mode;
}
