// What holds an order or a machine file back, said plainly next to the button it disables.
import { useMemo } from 'react';
import { useStore } from '../store';
import { blocking, designChecks, type Check } from '../model/validate';

/** The job's checks, worked out once per change of the design. */
export function useChecks(): Check[] {
  const project = useStore((s) => s.project);
  return useMemo(() => designChecks(project), [project]);
}

/** The blocking problems for orders (Eagle, hardware) or the CNC files. */
export function useBlocks(what: 'orders' | 'cnc'): Check[] {
  const checks = useChecks();
  return useMemo(() => blocking(checks, what), [checks, what]);
}

export function HeldBack({ blocks, what }: { blocks: Check[]; what: string }) {
  if (!blocks.length) return null;
  return (
    <div className="warn held-back" role="status">
      <b>{what} held back until {blocks.length === 1 ? 'this is' : `these ${blocks.length} are`} fixed in the design:</b>
      <ul>{blocks.slice(0, 8).map((b) => <li key={b.message}>{b.room ? `${b.room}: ` : ''}{b.message}</li>)}</ul>
      {blocks.length > 8 && <span>…and {blocks.length - 8} more.</span>}
    </div>
  );
}
