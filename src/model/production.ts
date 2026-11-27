// Manufacturing-only work: contract CNC cutting, cabinet boxes and components, HDF doors, panels,
// furniture parts and repeat products for contractors and other shops. No room design, renderings,
// client portal or install: an order is a customer, a list of items, a price worked out from material,
// machine time and the owner's attended time, a due date and a short workflow (quote → ordered →
// cutting → ready → delivered → invoiced → paid). A finished order can be copied for a repeat.
import { uid } from './defaults';

export type OrderKind = 'cnc' | 'components' | 'doors' | 'panels' | 'furniture' | 'product' | 'other';
export const orderKindLabel: Record<OrderKind, string> = { cnc: 'Contract CNC cutting', components: 'Cabinet components', doors: 'HDF doors', panels: 'Architectural panels', furniture: 'Furniture components', product: 'Repeat product', other: 'Other' };
export type OrderStatus = 'quote' | 'ordered' | 'cutting' | 'ready' | 'delivered' | 'invoiced' | 'paid' | 'lost';
export const ORDER_FLOW: OrderStatus[] = ['quote', 'ordered', 'cutting', 'ready', 'delivered', 'invoiced', 'paid'];
export const orderStatusLabel: Record<OrderStatus, string> = { quote: 'Quoted', ordered: 'Ordered', cutting: 'In production', ready: 'Ready', delivered: 'Delivered', invoiced: 'Invoiced', paid: 'Paid', lost: 'Lost' };

export interface OrderItem {
  id: string;
  desc: string;
  qty: number;
  /** Material (sheet goods, HDF) per unit, the shop's cost. */
  materialCost: number;
  /** Sheets per unit, for the CNC load. */
  sheets?: number;
  /** CNC run minutes per unit. */
  cncMinutes: number;
  /** The owner's hands-on minutes per unit (edgebanding, sanding, assembly, packing). */
  laborMinutes: number;
}
export interface ProductionOrder {
  id: string;
  number?: number;
  customer: string;
  customerType: 'contractor' | 'cabinet shop' | 'designer' | 'homeowner' | 'other';
  kind: OrderKind;
  source?: string;
  items: OrderItem[];
  /** Program and setup time for the order, minutes, once. */
  setupMinutes: number;
  /** $ an hour for the CNC's time, and for the owner's. */
  machineRate: number;
  laborRate: number;
  /** Markup on material, %. */
  materialMarkupPct: number;
  /** Agreed price, when it differs from the worked-out one. */
  price?: number;
  status: OrderStatus;
  due?: string;
  quotedOn?: string;
  orderedOn?: string;
  deliveredOn?: string;
  paidOn?: string;
  lostReason?: string;
  /** What it actually took, once done. */
  actual?: { materials?: number; cncHours?: number; laborHours?: number };
  /** The order this one repeats. */
  repeatOf?: string;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export const newOrder = (o: Partial<ProductionOrder> = {}): ProductionOrder => ({
  id: uid('ord'), customer: '', customerType: 'contractor', kind: 'cnc', items: [], setupMinutes: 30, machineRate: 120, laborRate: 75, materialMarkupPct: 20, status: 'quote', quotedOn: new Date().toISOString().slice(0, 10), createdAt: Date.now(), ...o,
});
export const newItem = (desc = ''): OrderItem => ({ id: uid('item'), desc, qty: 1, materialCost: 0, sheets: 0, cncMinutes: 0, laborMinutes: 0 });

const r2 = (v: number) => Math.round(v * 100) / 100;
export interface OrderPrice {
  materials: number;
  materialsCharged: number;
  sheets: number;
  cncHours: number;
  /** The owner's hours: setup, the attended share of the CNC's run, and hands-on work. */
  ownerHours: number;
  laborHours: number;
  worked: number;
  price: number;
  /** Price less material and the owner's time at the direct labor rate: what's left for the machine and overhead. */
  contribution: number;
  perOwnerHour: number;
  lines: { id: string; desc: string; qty: number; unit: number; total: number }[];
}
/** Price an order: material with markup, machine time at the machine rate, the owner's time at the labor rate. */
export function priceOrder(o: ProductionOrder, attendedShare = 0.3, directLaborRate = 35): OrderPrice {
  const setupH = (o.setupMinutes || 0) / 60;
  const lines = o.items.map((it) => {
    const unit = it.materialCost * (1 + o.materialMarkupPct / 100) + (it.cncMinutes / 60) * o.machineRate + (it.laborMinutes / 60) * o.laborRate;
    return { id: it.id, desc: it.desc, qty: it.qty, unit: r2(unit), total: r2(unit * it.qty) };
  });
  const materials = o.items.reduce((t, it) => t + it.materialCost * it.qty, 0);
  const cncHours = setupH + o.items.reduce((t, it) => t + (it.cncMinutes * it.qty) / 60, 0);
  const laborHours = o.items.reduce((t, it) => t + (it.laborMinutes * it.qty) / 60, 0);
  const ownerHours = setupH + (cncHours - setupH) * attendedShare + laborHours;
  const worked = lines.reduce((t, l) => t + l.total, 0) + setupH * o.machineRate;
  const price = o.price ?? Math.round(worked);
  const contribution = price - materials - ownerHours * directLaborRate;
  return { materials: r2(materials), materialsCharged: r2(materials * (1 + o.materialMarkupPct / 100)), sheets: o.items.reduce((t, it) => t + (it.sheets ?? 0) * it.qty, 0), cncHours: r2(cncHours), ownerHours: r2(ownerHours), laborHours: r2(laborHours), worked: r2(worked), price, contribution: r2(contribution), perOwnerHour: ownerHours ? r2((price - materials) / ownerHours) : 0, lines };
}

/** The next step of an order's workflow, with the date it records. */
export function advance(o: ProductionOrder, today = new Date().toISOString().slice(0, 10)): ProductionOrder {
  const i = ORDER_FLOW.indexOf(o.status);
  if (i < 0 || i === ORDER_FLOW.length - 1) return o;
  const status = ORDER_FLOW[i + 1];
  return { ...o, status, ...(status === 'ordered' ? { orderedOn: today } : status === 'delivered' ? { deliveredOn: today } : status === 'paid' ? { paidOn: today } : {}), updatedAt: Date.now() };
}
/** A copy for a repeat order: same items and rates, a new quote. */
export const repeatOrder = (o: ProductionOrder): ProductionOrder => newOrder({ customer: o.customer, customerType: o.customerType, kind: o.kind, source: o.source, items: o.items.map((it) => ({ ...it, id: uid('item') })), setupMinutes: o.setupMinutes, machineRate: o.machineRate, laborRate: o.laborRate, materialMarkupPct: o.materialMarkupPct, repeatOf: o.id });

/** An order as the pipeline counts it. */
export const orderLead = (o: ProductionOrder, price = priceOrder(o).price) => ({
  key: `order:${o.id}`, name: `${o.customer || 'Order'} (${orderKindLabel[o.kind]})`, source: o.source ?? '', projectType: 'Manufacturing only', inquiryOn: o.quotedOn, quoteOn: o.quotedOn, quoteValue: price,
  outcome: o.status === 'lost' ? 'lost' as const : o.status === 'quote' ? 'open' as const : 'sold' as const, outcomeOn: o.status === 'lost' ? o.updatedAt ? new Date(o.updatedAt).toISOString().slice(0, 10) : undefined : o.orderedOn,
  ...(o.lostReason ? { lostReason: o.lostReason } : {}), ...(o.status !== 'quote' && o.status !== 'lost' ? { revenue: price } : {}), inBacklog: ['ordered', 'cutting', 'ready'].includes(o.status),
});
