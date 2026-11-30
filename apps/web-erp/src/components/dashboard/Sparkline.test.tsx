import { TrendingUp } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KpiCard } from './KpiCard';
import { Sparkline } from './Sparkline';

describe('Sparkline', () => {
  it('draws nothing for fewer than two months', () => {
    expect(renderToStaticMarkup(<Sparkline values={[5]} />)).toBe('');
  });
  it('is decorative and ends at the latest month, oldest at the left', () => {
    const svg = renderToStaticMarkup(<Sparkline values={[0, 50, 100]} />);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('d="M0.0,30.0 L60.0,16.0 L120.0,2.0"');
    expect(svg).toMatch(/<circle cx="120" cy="2"/);
  });
  it('keeps zero on the scale when every month is negative', () => {
    const svg = renderToStaticMarkup(<Sparkline values={[-100, -50]} tone="danger" />);
    expect(svg).toContain('d="M0.0,30.0 L120.0,16.0"');
    expect(svg).toContain('var(--color-danger-brand)');
  });
});

describe('KpiCard', () => {
  it('shows the change and the trend only when given', () => {
    const plain = renderToStaticMarkup(<KpiCard label="Revenue" value="10.00" icon={TrendingUp} />);
    const svgs = (html: string) => html.split('<svg').length - 1;
    expect(svgs(plain)).toBe(1); // the icon only
    const rich = renderToStaticMarkup(
      <KpiCard label="Revenue" value="10.00" icon={TrendingUp} trend={[1, 2]} change="▲ 10.0%" />,
    );
    expect(svgs(rich)).toBe(2); // icon and trend line
    expect(rich).toContain('▲ 10.0%');
  });
});
