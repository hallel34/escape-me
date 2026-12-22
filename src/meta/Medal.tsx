import type { BadgeId } from './profile';
import { Icon } from '../ui/icons';
import type { IconName } from '../ui/icons';
const ICON: Record<BadgeId, IconName> = { first: 'unlock', 'no-hints': 'bulb', 'perfect-room': 'star', improve: 'refresh', 'all-kinds': 'eye', 'daily-3': 'flame', 'daily-7': 'calendar', hard: 'shield', clock: 'clock', host: 'home', 'all-rooms': 'key', master: 'trophy' };
export function Medal({ id, on }: { id: BadgeId; on: boolean }) { return <span className={`medal${on ? ' on' : ''}`} aria-hidden="true"><svg viewBox="0 0 60 60" width="60" height="60"><path d="M30 2l7 5 8.5-1 4 7.5 7.8 3.5-.8 8.500L61 33l-5 7 .8 8.5-8 3-4.3 7.5-8.5-1.500L30 62l-6-4.5-8.5 1.5-4.3-7.5-8-3L4 40l-5-7 4.5-7.5-.8-8.500L10.5 13.500l4-7.500L23 7z" transform="translate(3 2.5) scale(.9)" /><circle cx="30" cy="31" r="19" /></svg><Icon name={ICON[id]} size={25} /></span>; }
