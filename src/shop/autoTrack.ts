// Noticing work done in Cabinet Studio, so desk time (consultations, estimating, design, engineering,
// ordering, the books) gets on the clock without starting a timer. It notes only *that* the owner was
// active (a click, a key, a scroll: never which key or what was typed), which tab and which design,
// and only while the page is in front and has the focus. After the idle time with no input, the
// stretch ends (a minute after the last input). Nothing is noted while the timer runs or is paused
// (the timer is the record then). Stretches shorter than the minimum are dropped. What's noted goes to
// the portal as provisional entries, which fill only time nothing else covers, for the owner to
// confirm on the day's timeline. It can be turned off, and the idle time and the tab-to-activity
// mapping changed (Job & clock → Devices and detection).
import { useShop } from './shop';
import { useStore } from '../store';
import { SHOP_JOB, activitiesNow } from './clockSync';
import { clockProvisional } from '../portal';

export interface Seg { key: string; jobId: string; phase: string; start: number; end: number; note?: string }
export interface AutoInput { now: number; visible: boolean; focused: boolean; timer: boolean; auto: { enabled: boolean; idleMinutes: number; minMinutes: number }; key: string; jobId: string; phase: string; note?: string }

const TICK = 15e3;
/** The rules, apart from the page: fed input times and a tick every 15 seconds; hands back finished stretches. */
export class AutoTracker {
  last = 0;
  seg: Seg | null = null;
  input(t: number) { this.last = Math.max(this.last, t); }
  /** A tick: extend the stretch, start a new one, or end it. Returns the stretches that just ended and are long enough. */
  tick(i: AutoInput): Seg[] {
    const out: Seg[] = [];
    const idle = i.auto.idleMinutes * 60e3;
    const close = (end: number) => {
      if (!this.seg) return;
      this.seg.end = Math.max(this.seg.start, Math.min(this.seg.end, end));
      if (this.seg.end - this.seg.start >= i.auto.minMinutes * 60e3) out.push(this.seg);
      this.seg = null;
    };
    const active = i.auto.enabled && i.visible && i.focused && !i.timer && i.now - this.last < idle;
    if (!active) { close(Math.min(i.now, this.last + 60e3)); return out; }
    if (this.seg && this.seg.key === i.key && i.now - this.seg.end <= idle) { this.seg.end = i.now; return out; }
    close(this.seg ? Math.min(this.seg.end, i.now) : i.now);
    this.seg = { key: i.key, jobId: i.jobId, phase: i.phase, start: Math.max(this.last - 60e3, i.now - TICK), end: i.now, ...(i.note ? { note: i.note } : {}) };
    return out;
  }
}

const KEY = 'cabinet-studio.auto.pending.v1';
let started = false;
/** Start noticing (once, when the app opens). It does nothing until the clock is on the portal and detection is on. */
export function startAutoTrack() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const tr = new AutoTracker();
  let pending: Seg[] = [];
  try { pending = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Seg[]; } catch { pending = []; }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(pending.slice(-200))); } catch { /* this device only */ } };
  let lastMove = 0;
  const mark = () => tr.input(Date.now());
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(ev, mark, { capture: true, passive: true });
  // Moving the mouse over a drawing counts too, noted at most every 5 seconds
  window.addEventListener('pointermove', () => { const t = Date.now(); if (t - lastMove > 5e3) { lastMove = t; tr.input(t); } }, { capture: true, passive: true });
  let sending = false;
  const flush = async () => {
    if (sending || !pending.length || useShop.getState().clock.authority !== 'portal') return;
    sending = true;
    const batch = pending.slice(0, 50);
    try {
      await clockProvisional(`auto-${batch[0].start.toString(36)}-${batch[batch.length - 1].end.toString(36)}-${batch.length}`, batch.map(({ jobId, phase, start, end, note }) => ({ jobId, phase, start, end, ...(note ? { note } : {}) })));
      pending = pending.slice(batch.length); keep();
    } catch { /* kept for the next try */ } finally { sending = false; }
  };
  const tick = () => {
    const s = useShop.getState();
    if (s.clock.authority !== 'portal') return;
    const auto = s.clock.state?.settings.auto;
    if (!auto) return;
    const st = useStore.getState();
    const mode = st.meeting ? 'clients' : st.mode;
    const phase = auto.map[mode] ?? 'Admin';
    const act = activitiesNow().find((a) => a.id === phase);
    const linked = st.project.shopJobId && s.jobs[st.project.shopJobId] ? st.project.shopJobId : undefined;
    const jobId = act && !act.project ? SHOP_JOB : linked ?? SHOP_JOB;
    // A design with no job on the clock yet (a lead): the shop's time, noting which design, to assign later
    const note = jobId === SHOP_JOB && act?.project ? `${st.project.name}` : undefined;
    const ended = tr.tick({ now: Date.now(), visible: document.visibilityState === 'visible', focused: document.hasFocus(), timer: !!s.clock.state?.timer, auto, key: `${mode}|${jobId}|${note ?? ''}`, jobId, phase, note });
    if (ended.length) { pending.push(...ended); keep(); }
  };
  window.setInterval(tick, TICK);
  window.setInterval(() => void flush(), 120e3);
  const away = () => { tick(); void flush(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') away(); });
  window.addEventListener('pagehide', away);
}
