import type { Place } from '@/lib/account';
import { zoneName } from '@/lib/time';
import type { ZoneGroup } from './forms';

/** Asia/Ho_Chi_Minh as people read it: Ho Chi Minh */
export const cityOf = (zone: string) => zone.split('/').slice(1).reverse().join(', ').replaceAll('_', ' ') || zone;
const canonical = (zone: string) => new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;

/** Every time zone, grouped: ours first, then the rest of the world. `now` is always in the list, whatever it's called. */
export function zoneGroups(places: Place[], now: string): ZoneGroup[] {
  const label = (name: string) => `${cityOf(name)}, ${zoneName(name)}`, sort = (names: string[]) => names.map((name) => ({ name, label: label(name) })).sort((a, b) => a.label.localeCompare(b.label));
  const near = [...new Set([...places.map((p) => p.zone), 'Asia/Makassar', 'Asia/Jayapura'])], known = new Set(near.map(canonical)), far = new Map<string, string[]>();
  for (const name of [...Intl.supportedValuesOf('timeZone'), ...(near.includes(now) ? [] : [now])]) {
    const region = name.split('/')[0]!;
    if (name.includes('/') && !known.has(canonical(name)) || name === now && !near.includes(now)) far.set(region, [...new Set([...(far.get(region) ?? []), name])]);
  }
  return [{ region: 'Southeast Asia', zones: sort(near) }, ...[...far].sort(([a], [b]) => a.localeCompare(b)).map(([region, names]) => ({ region, zones: sort(names) }))];
}
