/** One line-icon family for all interface chrome (24px grid, 1.8 stroke). Emoji stay only as game content. */
const P = {
  back: 'M9 5l7 7-7 7', next: 'M15 5l-7 7 7 7', home: 'M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5', clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2',
  bulb: 'M9 18h6M10 21h4M8 14.5A6 6 0 1116 14.5c-.8.7-1 1.5-1 2.500H9c0-1-.2-1.8-1-2.500z', bag: 'M6 8h12l1 12H5L6 8zM9 8V6.500a3 3 0 016 0V8',
  sound: 'M4 10v4h3l5 4V6L7 10H4zM15.5 9a4 4 0 010 6M18 6.500a8 8 0 010 11', mute: 'M4 10v4h3l5 4V6L7 10H4zM16 10l4 4M20 10l-4 4',
  gear: 'M12 15.200a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.400zM19 12l2-1.2-1.7-3-2.2.8a7 7 0 00-1.8-1L15 5.200h-3.500L11 7.600a7 7 0 00-1.8 1L7 7.800l-1.7 3L7.2 12l-1.9 1.2 1.7 3 2.2-.8a7 7 0 001.8 1l.5 2.400H15l.4-2.400a7 7 0 001.8-1l2.2.8 1.7-3L19 12z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3M12 15v2', unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 016.8-1.200M12 15v2', check: 'M5 12.500l4.5 4.500L19 7.5', close: 'M6 6l12 12M18 6L6 18',
  play: 'M17 5.500L7 12l10 6.500z', trophy: 'M8 4h8v5a4 4 0 01-8 0V4zM8 5.500H4.500V7A3.5 3.5 0 008 10.500M16 5.500h3.500V7a3.5 3.5 0 01-3.5 3.500M12 13v4M8.5 20h7M10 17h4v3h-4z',
  calendar: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM5 20c.6-3.7 3.3-5.5 7-5.500s6.4 1.8 7 5.5', refresh: 'M19 12a7 7 0 11-2.1-5M19 4v4h-4', share: 'M12 15V4M8 7.500L12 4l4 3.500M5 13v7h14v-7',
  key: 'M8.5 15a4 4 0 100-8 4 4 0 000 8zM12 11h9M18 11v3.500M15 11v2.5', eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 14.500a2.5 2.5 0 100-5 2.5 2.5 0 000 5z', flame: 'M12 3c.5 3 4.8 5 4.8 10a4.8 4.8 0 01-9.6 0c0-2 .9-3 1.8-4 .3 1.5 1 2 1.6 2C10.6 8.5 10.5 5.5 12 3z',
  shield: 'M12 3l7 3v5.500c0 4.5-3 7.7-7 9.5-4-1.8-7-5-7-9.500V6z', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4M8 12h8', star: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z', chart: 'M5 20V11M12 20V5M19 20v-6', compass: 'M12 21a9 9 0 100-18 9 9 0 000 18zM15.5 8.500l-2 5-5 2 2-5z',
  camera: 'M4 8h4l1.5-2.500h5L16 8h4v11H4zM12 16.500a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.400z', torch: 'M8 4h8v3l-2 3v10h-4V10L8 7zM12 13v2', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', target: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.500a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 12h.01', book: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11', undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-4',
} as const;
export type IconName = keyof typeof P;
export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;
}
