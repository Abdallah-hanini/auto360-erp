/** What the appointments screen shows of a day, as chosen in its URL (no server-only imports). */
import { APPOINTMENT_STATUSES } from '@erp/validation';

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export interface AppointmentView {
  layout: 'day' | 'list';
  status: AppointmentStatus | '';
  q: string;
  /** Only times that can still be booked. */
  free: boolean;
}

const one = (v: unknown) => (typeof v === 'string' ? v : '');

/** Reads the URL; anything unexpected counts as "not filtered". */
export function parseAppointmentView(sp: Record<string, string | string[] | undefined>): AppointmentView {
  return {
    layout: sp.view === 'list' ? 'list' : 'day',
    status: APPOINTMENT_STATUSES.find((s) => s === sp.status) ?? '',
    q: one(sp.q).trim().slice(0, 80),
    free: sp.free === '1',
  };
}

/** The screen's address for a branch and day, keeping what is chosen unless changed. */
export function appointmentsHref(
  base: string,
  at: { branch: string; date: string },
  view: AppointmentView,
  change: Partial<AppointmentView & { date: string }> = {},
): string {
  const v = { ...view, ...change };
  const q = new URLSearchParams({ branch: at.branch, date: change.date ?? at.date });
  if (v.layout === 'list') q.set('view', 'list');
  if (v.status) q.set('status', v.status);
  if (v.q) q.set('q', v.q);
  if (v.free) q.set('free', '1');
  return `${base}?${q}`;
}

interface Searchable {
  status: string;
  service: string;
  vehicle: { plate: string; make: string; model: string };
  customer: { name: string; nameAr?: string | null; phone: string };
}

const squash = (s: string) => s.toLocaleLowerCase('en').replace(/\s+/g, '');

/**
 * Narrows a day's appointments. The API returns the whole day, so nothing is hidden beyond what is
 * filtered here. Spaces and letter case do not matter (plates and phones are typed many ways).
 */
export function matching<T extends Searchable>(appointments: T[], view: AppointmentView): T[] {
  const term = squash(view.q);
  return appointments.filter(
    (a) =>
      (!view.status || a.status === view.status) &&
      (!term ||
        [
          a.vehicle.plate,
          `${a.vehicle.make} ${a.vehicle.model}`,
          a.customer.name,
          a.customer.nameAr ?? '',
          a.customer.phone,
          a.service,
        ].some((field) => squash(field).includes(term))),
  );
}

/** Share of the day's bay time that is booked, in whole per cent. */
export function bayLoad(slots: { booked: number }[], bays: number): number {
  const capacity = slots.length * bays;
  if (!capacity) return 0;
  return Math.round((slots.reduce((n, s) => n + Math.min(s.booked, bays), 0) / capacity) * 100);
}
