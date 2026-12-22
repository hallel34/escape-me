import type { ReactNode } from 'react';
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
const px = (x: number) => ((x + 6.5) / 13) * 100;
/** Depth is stretched a little around the narrow hallway so every room stays a comfortable touch target. */
const Z_STOPS: [number, number][] = [[-5, 0], [-0.8, 40], [0.8, 58], [2, 70], [5, 100]];
const pz = (z: number) => {
  for (let i = 1; i < Z_STOPS.length; i++) {
    const [z0, p0] = Z_STOPS[i - 1]; const [z1, p1] = Z_STOPS[i];
    if (z <= z1) return p0 + ((z - z0) / (z1 - z0)) * (p1 - p0);
  }
  return 100;
};
const pc = (n: number) => `${n.toFixed(2)}%`;

export interface MapPin { use: SpotUse; label: ReactNode; title: string }

export function pinClass(kind: SpotUse['kind']): string {
  return kind === 'stage' ? 'cr-pin-stage' : kind === 'final' ? 'cr-pin-final' : 'cr-pin-pickup';
}

export default function HouseMap({ pins, activeKey, room, onRoom }: {
  pins: MapPin[];
  /** `${kind}:${id}` of the piece being placed, if any */
  activeKey: string | null;
  room: RoomId | null;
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
            style={{ left: pc(px(b.x0)), top: pc(pz(b.z0)), width: pc(px(b.x1) - px(b.x0)), height: pc(pz(b.z1) - pz(b.z0)) }}
            onClick={() => onRoom(r.id)}
          >
            <span className="cr-room-name">{SHORT[r.id]}</span>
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
