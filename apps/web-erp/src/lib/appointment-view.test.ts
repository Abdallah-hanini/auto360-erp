import { appointmentsHref, bayLoad, matching, parseAppointmentView } from './appointment-view';

const a = (status: string, plate: string, name: string, service: string) => ({
  status,
  service,
  vehicle: { plate, make: 'Toyota', model: 'Hilux' },
  customer: { name, nameAr: null, phone: '+974 5555 0101' },
});

describe('appointments view', () => {
  it('ignores anything unexpected in the URL', () => {
    expect(parseAppointmentView({ view: 'grid', status: 'gone', q: ['a'], free: 'yes' })).toEqual({
      layout: 'day',
      status: '',
      q: '',
      free: false,
    });
  });

  it('keeps the filters while moving between days', () => {
    const view = parseAppointmentView({ status: 'booked', free: '1' });
    const at = { branch: 'b', date: '2026-12-05' };
    expect(appointmentsHref('/a', at, view, { date: '2026-12-06' })).toBe(
      '/a?branch=b&date=2026-12-06&status=booked&free=1',
    );
    expect(appointmentsHref('/a', at, view, { status: '', free: false, layout: 'list' })).toBe(
      '/a?branch=b&date=2026-12-05&view=list',
    );
  });

  it('narrows by status and by plate, name, phone or service, whatever the spacing', () => {
    const day = [a('booked', '123 456', 'Khalid', 'Oil change'), a('cancelled', '999', 'Noura', 'Brakes')];
    const find = (sp: Record<string, string>) =>
      matching(day, parseAppointmentView(sp)).map((x) => x.vehicle.plate);
    expect(find({})).toEqual(['123 456', '999']);
    expect(find({ q: '123456' })).toEqual(['123 456']);
    expect(find({ q: 'noura' })).toEqual(['999']);
    expect(find({ q: '55550101', status: 'cancelled' })).toEqual(['999']);
    expect(find({ q: 'brake', status: 'booked' })).toEqual([]);
  });

  it('measures how much of the bay time is booked', () => {
    expect(bayLoad([], 2)).toBe(0);
    expect(bayLoad([{ booked: 2 }, { booked: 1 }, { booked: 0 }, { booked: 0 }], 2)).toBe(38);
  });
});
