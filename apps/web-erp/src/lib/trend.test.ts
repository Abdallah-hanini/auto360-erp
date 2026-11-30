import { cents, changePct, minus } from './trend';

describe('trend', () => {
  it('parses decimal strings to exact cents', () => {
    expect(cents('1234.5')).toBe(123450n);
    expect(cents('-0.07')).toBe(-7n);
    expect(cents('0')).toBe(0n);
  });
  it('change in percent, one decimal, half away from zero; null on a zero base', () => {
    expect(changePct('110.00', '100.00')).toBe('10.0');
    expect(changePct('90.00', '100.00')).toBe('-10.0');
    expect(changePct('100.00', '300.00')).toBe('-66.7');
    expect(changePct('200.00', '300.00')).toBe('-33.3');
    expect(changePct('0.01', '0.00')).toBeNull();
    expect(changePct('-50.00', '-100.00')).toBe('50.0'); // a loss halved is an improvement
    expect(changePct('100.05', '100.00')).toBe('0.1'); // 0.05 % rounds half away from zero
  });
});

describe('minus', () => {
  it('subtracts exactly', () => {
    expect(minus('100.10', '0.20')).toBe('99.90');
    expect(minus('0.05', '1.00')).toBe('-0.95');
  });
});
