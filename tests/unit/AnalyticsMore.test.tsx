import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Analytics } from '@/app/components/Analytics';
import { mockRecords } from '@/app/components/csvRecords';

// Recompute the dashboard numbers independently
function stats(recs = mockRecords) {
  const isNotTracked = (id: string) => { const n = parseInt(id.replace('csv-', '')); return !isNaN(n) && n % 4 === 0; };
  const total = recs.length;
  const employed = recs.filter(r => r.status !== 'Unemployed').length;
  const notTracked = recs.filter(r => r.status === 'Unemployed' && isNotTracked(r.id)).length;
  const unemployed = recs.filter(r => r.status === 'Unemployed').length - notTracked;
  return { total, employed, unemployed, notTracked,
    rate: total ? Math.round(employed / total * 100) : 0,
    tracked: total ? Math.round((total - notTracked) / total * 100) : 0 };
}
const metric = (label: RegExp) => screen.getByText(label).parentElement!.querySelector('p.text-3xl')!.textContent;

describe('Analytics - numbers', () => {
  it('employed + unemployed + not tracked = total', () => {
    const s = stats();
    expect(s.employed + s.unemployed + s.notTracked).toBe(s.total);
  });

  it('shows the correct employment rate and tracked rate for super admin', () => {
    const s = stats();
    render(<Analytics userRole="admin" />);
    expect(screen.getByText(`${s.rate}% post-graduation employment`)).toBeInTheDocument();
    expect(screen.getByText(`${s.notTracked} profiles pending updates`)).toBeInTheDocument();
    expect(screen.getAllByText(`${s.tracked}%`).length).toBeGreaterThan(0);
  });

  it.each(['BSIT', 'BEED', 'BSBA-FM', 'BSBA-OM', 'BSOA'])('correct rate for %s chair', (c) => {
    const s = stats(mockRecords.filter(r => r.course === c));
    render(<Analytics userRole={`admin.${c.toLowerCase()}`} />);
    expect(screen.getByText(`${s.rate}% post-graduation employment`)).toBeInTheDocument();
  });

  it('batch filter recalculates the numbers', async () => {
    render(<Analytics userRole="admin" />);
    await userEvent.setup().selectOptions(screen.getAllByRole('combobox')[0], '2017-2018');
    const s = stats(mockRecords.filter(r => r.batch === '2017-2018'));
    expect(screen.getByText(`${s.rate}% post-graduation employment`)).toBeInTheDocument();
    expect(screen.getAllByText(/Batch 2017-2018/).length).toBeGreaterThan(0);
  });

  it('super admin course switch recalculates and resets the batch', async () => {
    const user = userEvent.setup();
    render(<Analytics userRole="admin" />);
    const [batchSel, courseSel] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    await user.selectOptions(batchSel, '2017-2018');
    await user.selectOptions(courseSel, 'BEED');
    expect(batchSel.value).toBe('all');
    const s = stats(mockRecords.filter(r => r.course === 'BEED'));
    expect(screen.getByText(`${s.rate}% post-graduation employment`)).toBeInTheDocument();
  });

  it('course chairs do not get the course switcher', () => {
    render(<Analytics userRole="admin.bsit" />);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByText(/Departmental analysis for BSIT/)).toBeInTheDocument();
  });

  it('batch summary table shows every batch', () => {
    render(<Analytics userRole="admin" />);
    for (const b of new Set(mockRecords.map(r => r.batch))) expect(screen.getAllByText(b).length).toBeGreaterThan(0);
  });
});
