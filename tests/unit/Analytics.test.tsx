import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Analytics } from '@/app/components/Analytics';
import { mockRecords } from '@/app/components/csvRecords';

describe('Analytics', () => {
  it('shows total alumni for super admin', () => {
    render(<Analytics userRole="admin" />);
    expect(screen.getAllByText(String(mockRecords.length)).length).toBeGreaterThan(0);
  });
  it('scopes totals to the chair course', () => {
    render(<Analytics userRole="admin.bsit" />);
    const n = mockRecords.filter(r => r.course === 'BSIT').length;
    expect(screen.getAllByText(String(n)).length).toBeGreaterThan(0);
  });
});
