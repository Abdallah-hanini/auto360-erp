import { extractDatabaseUrl } from './database-url';

const plain = 'postgresql://u:p@ep-x-pooler.example.test/erp?sslmode=require';

describe('extractDatabaseUrl', () => {
  it('keeps a plain URL', () => {
    expect(extractDatabaseUrl(plain)).toBe(plain);
  });
  it('finds the URL inside quotes or a psql command', () => {
    expect(extractDatabaseUrl(`"${plain}"`)).toBe(plain);
    expect(extractDatabaseUrl(`psql '${plain}'`)).toBe(plain);
    expect(extractDatabaseUrl(` DATABASE_URL=${plain} `)).toBe(plain);
  });
  it('drops channel_binding', () => {
    expect(extractDatabaseUrl(`${plain}&channel_binding=require`)).toBe(plain);
    expect(extractDatabaseUrl(`${plain}&channel_binding=require&pgbouncer=true`)).toBe(
      `${plain}&pgbouncer=true`,
    );
  });
  it('returns undefined without a postgres URL', () => {
    expect(extractDatabaseUrl('<Neon pooled string>')).toBeUndefined();
    expect(extractDatabaseUrl(undefined)).toBeUndefined();
  });
});
