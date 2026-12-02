import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlumniRecords } from '@/app/components/AlumniRecords';
import { mockRecords } from '@/app/components/csvRecords';

const dirCount = () => Number(screen.getByText(/Alumni Directory \(/).textContent!.match(/\((\d+)\)/)![1]);

describe('AlumniRecords', () => {
  it('super admin sees every record', () => {
    render(<AlumniRecords userRole="admin" />);
    expect(dirCount()).toBe(mockRecords.length);
  });

  it.each(['BSIT', 'BEED', 'BSBA-FM', 'BSBA-OM', 'BSOA'])('course chair only sees %s records', (course) => {
    render(<AlumniRecords userRole={`admin.${course.toLowerCase()}`} />);
    expect(dirCount()).toBe(mockRecords.filter(r => r.course === course).length);
  });

  it('search matches by name case-insensitively', async () => {
    const r = mockRecords[0];
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().type(screen.getByPlaceholderText('Search name, ID...'), r.givenName.toLowerCase());
    expect(dirCount()).toBeGreaterThanOrEqual(1);
  });

  it('search by student ID finds exactly that record', async () => {
    const r = mockRecords[5];
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().type(screen.getByPlaceholderText('Search name, ID...'), r.studentId);
    expect(dirCount()).toBe(mockRecords.filter(x => x.studentId.toLowerCase().includes(r.studentId.toLowerCase())).length);
  });

  it('nonsense search yields zero and disables export', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().type(screen.getByPlaceholderText('Search name, ID...'), 'zzzqqqxxx');
    expect(dirCount()).toBe(0);
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled();
  });

  it('status filter narrows results', async () => {
    render(<AlumniRecords userRole="admin" />);
    const selects = screen.getAllByRole('combobox');
    await userEvent.setup().selectOptions(selects[2], 'Unemployed');
    expect(dirCount()).toBe(mockRecords.filter(r => r.status === 'Unemployed').length);
  });
});
