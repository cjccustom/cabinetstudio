// Shop › Orders (CS-654 W6): everything bought for the job, in one place. These sections were the Design screen's
// right-panel Orders tab; they are the same components, unchanged, so what is ordered and how it is sized is
// exactly as before. The release gate (drawings approved, deposit, hardware) stays first, as it was.
import { useStore } from '../store';
import { roomProjects } from '../model/rooms';
import { OrderList } from './PartsTable';
import { ReleasePanel } from './Release';
import { EagleRequests } from './EagleRequests';
import { HardwareOrder } from './HardwareOrder';
import { LightingOrder } from './LightingOrder';
import { BeadboardOrder } from './BeadboardOrder';
import { DoorOrderList, MoldingOrder } from './MoldingOrder';

export function OrdersPage({ openDrawerCalculator }: { openDrawerCalculator: () => void }) {
  const project = useStore((s) => s.project);
  const rooms = roomProjects(project);
  return (
    <main className="stage settings-stage orders-stage">
      <div className="settings-col wide">
        <h2>Orders for {project.name || 'this job'}</h2>
        <p className="hint">Doors, drawer fronts and dovetail drawer boxes for the whole job, sized from the face frame openings (finished width × height), then hardware, lighting, beadboard and mouldings. Release comes first: nothing is ordered before the drawings are approved.</p>
        <p><button onClick={openDrawerCalculator}>Drawer box calculator…</button></p>
        <ReleasePanel />
        {(project.rooms?.length ?? 0) > 0 && <p className="hint">Every room of the job ({rooms.map((r) => r.roomName).join(', ')}): the same size from two rooms is one line.</p>}
        <OrderList cabinets={rooms.flatMap((r) => r.cabinets)} />
        <EagleRequests />
        <HardwareOrder />
        <LightingOrder />
        <BeadboardOrder />
        <MoldingOrder />
        <DoorOrderList />
      </div>
    </main>
  );
}
