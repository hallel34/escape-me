import type { RoomId } from '../../types';
import type { SpotUse } from '../../validation';
import { ROOMS, ROOM_MAP } from '../../world/catalog';

/**
 * Top-view floor plan of the house (v11). The rectangles are the same room
 * footprints the 3D house uses (x -6.5..6.5, z -5..5), so what the parent sees
 * here is where the players will really walk. Purely presentational: the
 * Creator owns the data and decides what a tap does.
 */
const RECT: Record<RoomId, { x0: number; x1: number; z0: number; z1: number }> = {
  living: { x0: -6.5, x1: -1.2, z0: -5.0, z1: 0.8 },
  kitchen: { x0: -1.2, x1: 6.5, z0: -5.0, z1: -0.8 },
  entrance: { x0: 3.4, x1: 6.5, z0: -0.8, z1: 2.0 },
  hallway: { x0: -1.2, x1: 3.4, z0: -0.8, z1: 0.8 },
  bedroom1: { x0: -6.5, x1: -1.2, z0: 0.8, z1: 5.0 },
  bedroom2: { x0: -1.2, x1: 3.4, z0: 0.8, z1: 5.0 },
  bathroom: { x0: 3.4, x1: 6.5, z0: 2.0, z1: 5.0 },
};
/** One-word names that fit inside a small room on a phone. */
const SHORT: Record<RoomId, string> = {
  entrance: 'כניסה', living: 'סלון', kitchen: 'מטבח', hallway: 'מסדרון', bedroom1: 'ילדים', bedroom2: 'הורים', bathroom: 'אמבטיה',
};
const pct = (v: number, min: number, span: number) => `${(((v - min) / span) * 100).toFixed(2)}%`;

export interface MapPin { use: SpotUse; label: string; title: string }

export function pinClass(kind: SpotUse['kind']): string {
  return kind === 'stage' ? 'cr-pin-stage' : kind === 'final' ? 'cr-pin-final' : 'cr-pin-pickup';
}

export default function HouseMap({ pins, activeKey, room, onRoom }: {
  pins: MapPin[];
  /** `${kind}:${id}` of the piece being placed, if any */
  activeKey: string | null;
  room: RoomId;
  onRoom: (room: RoomId) => void;
}) {
  return (
    <div className="cr-map" role="group" aria-label="מפת הבית — הקישו על חדר">
      {ROOMS.map((r) => {
        const b = RECT[r.id];
        const here = pins.filter((p) => p.use.room === r.id);
        const names = here.map((p) => p.title).join(', ');
        return (
          <button
            type="button" key={r.id} data-testid={`map-room-${r.id}`}
            className={`cr-room cr-room-${r.id}${room === r.id ? ' on' : ''}`}
            aria-pressed={room === r.id}
            aria-label={`${ROOM_MAP[r.id].label}${names ? ` — ${names}` : ' — ריק'}`}
            style={{ left: pct(b.x0, -6.5, 13), top: pct(b.z0, -5, 10), width: pct(b.x1, b.x0, 13), height: pct(b.z1, b.z0, 10) }}
            onClick={() => onRoom(r.id)}
          >
            <span className="cr-room-name"><span aria-hidden="true">{r.emoji}</span> {SHORT[r.id]}</span>
            {here.length ? (
              <span className="cr-room-pins">
                {here.map((p) => (
                  <span key={`${p.use.kind}:${p.use.id}`} className={`cr-pin ${pinClass(p.use.kind)}${activeKey === `${p.use.kind}:${p.use.id}` ? ' active' : ''}`}>{p.label}</span>
                ))}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
