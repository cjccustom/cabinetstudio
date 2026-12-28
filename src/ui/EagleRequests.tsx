import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { eagleRequests, requestText, requestTitle } from '../model/eagleRequest';
import { releaseStatus } from '../model/release';
import { logActivity } from '../model/dashboard';
import { HeldBack, useBlocks } from './Checks';

/** The quote requests to enter on Eagle's website, laid out like Eagle's confirmation emails. */
export function EagleRequests() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const requests = useMemo(() => eagleRequests(project), [project]);
  const blocksN = useBlocks('orders').length;
  const release = useMemo(() => releaseStatus(project, blocksN), [project, blocksN]);
  const [copied, setCopied] = useState<number | null>(null);
  const blocks = useBlocks('orders');
  if (!requests.length) return null;
  const copy = (i: number) => {
    navigator.clipboard.writeText(requestText(project.name, requests[i])).then(() => { setCopied(i); if (release.ready && !requests[i].quoteOnly.length) commit((p) => logActivity(p, 'order', `Eagle request copied to order: ${requestTitle[requests[i].kind].toLowerCase()}`)); }, () => setCopied(-1));
  };
  return (
    <div className="eagle-requests">
      <h4>Eagle quote requests</h4>
      <p className="hint">
        Enter each one on Eagle’s website as its own quote request.
        {!release.ready && ' Before the deposit, send them for pricing only; once Eagle’s price comes back, enter it below and the quote uses it in place of the estimate.'}
      </p>
      <HeldBack blocks={blocks} what="Eagle requests" />
      {requests.map((r, i) => (
        <div key={i} className="pgroup eagle-request">
          <div className="pgroup-head">
            <span>{requestTitle[r.kind]}</span>
            <span className="muted">{r.lines.reduce((t, l) => t + Number(l[r.kind === 'boxes' ? 1 : 2]), 0)} pcs</span>
          </div>
          {r.quoteOnly.length > 0 && (
            <div className="quote-only" role="alert">
              <strong>Quote only, not orderable yet.</strong>
              <ul>{r.quoteOnly.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}
          <dl className="eagle-config">
            {r.config.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <div className="table-wrap">
            <table>
              <thead><tr>{r.columns.map((c) => <th key={c} className={c === 'Type' ? '' : 'num'}>{c}</th>)}</tr></thead>
              <tbody>
                {r.lines.map((l, j) => (
                  <tr key={j}>{l.map((v, k) => <td key={k} className={r.columns[k] === 'Type' ? '' : 'num'}>{v}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.check.map((c) => <p key={c} className="warn">Check: {c}</p>)}
          {r.confirm.map((c) => <p key={c} className="hint">Before ordering: {c}</p>)}
          <div className="order-actions">
            <button disabled={blocks.length > 0} onClick={() => copy(i)}>{release.ready && !r.quoteOnly.length ? 'Copy request' : 'Copy for pricing'}</button>
            {copied === i && <span className="ok">Copied</span>}
            {copied === -1 && <span className="warn">Couldn’t reach the clipboard</span>}
          </div>
          {requests.findIndex((x) => x.kind === r.kind) === i && (
            <div className="eagle-quote">
              <label htmlFor={`eq-${r.kind}`}>Eagle’s price{requests.filter((x) => x.kind === r.kind).length > 1 ? `, all ${requestTitle[r.kind].toLowerCase()} requests` : ''}</label>
              <input id={`eq-${r.kind}`} key={project.eagleQuotes?.[r.kind] ?? 'none'} inputMode="decimal" placeholder="$ total" defaultValue={project.eagleQuotes?.[r.kind]?.toFixed(2) ?? ''}
                onBlur={(e) => {
                  const v = parseFloat(e.target.value.replace(/[$,]/g, ''));
                  commit((p) => {
                    const eq = { ...p.eagleQuotes };
                    if (Number.isFinite(v) && v > 0) eq[r.kind] = v; else delete eq[r.kind];
                    return { ...p, eagleQuotes: Object.keys(eq).length ? eq : undefined };
                  });
                }} />
              <span className="hint">{project.eagleQuotes?.[r.kind] != null ? 'Used on the quote. Clear it to go back to the estimate.' : 'Blank: the quote uses the estimate from Eagle’s price list.'}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
