import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlumniRecords } from '@/app/components/AlumniRecords';
import { mockRecords } from '@/app/components/csvRecords';

const dirCount = () => Number(screen.getByText(/Alumni Directory \(/).textContent!.match(/\((\d+)\)/)![1]);
const sugCount = () => Number(screen.getByText(/Suggestions & Feedback \(/).textContent!.match(/\((\d+)\)/)![1]);
// Minimal RFC 4180 CSV parser used to check the export like Excel would read it
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let val = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { val += '"'; i++; } else if (c === '"') q = false; else val += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(val); val = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(val); rows.push(row); row = []; val = ''; }
    else val += c;
  }
  if (val || row.length) { row.push(val); rows.push(row); }
  return rows;
}
const selects = () => screen.getAllByRole('combobox') as HTMLSelectElement[]; // [course, batch, status]

// Capture what the Export CSV button downloads
let downloaded: { text: string; filename: string } | null = null;
beforeEach(() => {
  downloaded = null;
  let lastBlob: Blob;
  (URL as any).createObjectURL = vi.fn((b: Blob) => { lastBlob = b; return 'blob:x'; });
  (URL as any).revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloaded = { text: '', filename: this.download };
    (downloaded as any).blob = lastBlob;
  });
});
async function exportCsv() {
  await userEvent.setup().click(screen.getByRole('button', { name: /export csv/i }));
  const blob: Blob = (downloaded as any).blob;
  downloaded!.text = await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(new TextDecoder('utf-8', { ignoreBOM: true }).decode(fr.result as ArrayBuffer)); fr.readAsArrayBuffer(blob); });
  return downloaded!;
}

describe('Alumni Records - filters', () => {
  it('batch filter shows only that batch', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().selectOptions(selects()[1], '2018-2019');
    expect(dirCount()).toBe(mockRecords.filter(r => r.batch === '2018-2019').length);
  });

  it('course filter (super admin) shows only that course', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().selectOptions(selects()[0], 'BEED');
    expect(dirCount()).toBe(mockRecords.filter(r => r.course === 'BEED').length);
  });

  it('course, batch, status and search filters combine', async () => {
    const user = userEvent.setup();
    render(<AlumniRecords userRole="admin" />);
    await user.selectOptions(selects()[0], 'BSIT');
    await user.selectOptions(selects()[1], '2019-2020');
    await user.selectOptions(selects()[2], 'Employed');
    expect(dirCount()).toBe(mockRecords.filter(r => r.course === 'BSIT' && r.batch === '2019-2020' && r.status === 'Employed').length);
  });

  it('course chair cannot change the course dropdown', () => {
    render(<AlumniRecords userRole="admin.bsit" />);
    expect(selects()[0]).toBeDisabled();
    expect(screen.getByText('BSIT Department Records')).toBeInTheDocument();
  });

  it('search by email works', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().type(screen.getByPlaceholderText('Search name, ID...'), mockRecords[10].email);
    expect(dirCount()).toBeGreaterThanOrEqual(1);
  });

  it('shows "No Records Found" when nothing matches', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().type(screen.getByPlaceholderText('Search name, ID...'), 'qqqqzzzz');
    expect(screen.getAllByText('No Records Found').length).toBeGreaterThan(0);
  });
});

describe('Alumni Records - suggestions tab', () => {
  it('lists every suggestion for the current scope', async () => {
    render(<AlumniRecords userRole="admin" />);
    const n = mockRecords.filter(r => r.suggestions).length;
    expect(sugCount()).toBe(n);
    await userEvent.setup().click(screen.getByRole('button', { name: /suggestions & feedback/i }));
    const first = mockRecords.find(r => r.suggestions)!;
    expect(screen.getAllByText(`"${first.suggestions}"`).length).toBeGreaterThan(0);
  });

  it('course chair only sees their own course suggestions', () => {
    render(<AlumniRecords userRole="admin.beed" />);
    expect(sugCount()).toBe(mockRecords.filter(r => r.course === 'BEED' && r.suggestions).length);
  });
});

describe('Alumni Records - details popup', () => {
  it('opens with full details and closes with the X button', async () => {
    const user = userEvent.setup();
    render(<AlumniRecords userRole="admin" />);
    const r = mockRecords[0];
    await user.click(screen.getAllByRole('button', { name: /view/i })[0]);
    expect(screen.getByText(`Student ID: ${r.studentId}`)).toBeInTheDocument();
    expect(screen.getAllByText(r.mobileNo).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(screen.queryByText(`Student ID: ${r.studentId}`)).not.toBeInTheDocument();
  });

  it('closes when clicking the dark background', async () => {
    const user = userEvent.setup();
    render(<AlumniRecords userRole="admin" />);
    await user.click(screen.getAllByRole('button', { name: /view/i })[0]);
    const label = screen.getByText(/^Student ID: /);
    await user.click(label.closest('.fixed')!);
    expect(screen.queryByText(/^Student ID: /)).not.toBeInTheDocument();
  });
});

describe('Alumni Records - CSV export', () => {
  it('downloads one row per visible record plus a header', async () => {
    render(<AlumniRecords userRole="admin.bsit" />);
    const { text, filename } = await exportCsv();
    expect(text.charCodeAt(0)).toBe(0xfeff); // UTF-8 marker so Excel shows Ñ correctly
    const lines = text.slice(1).split('\r\n');
    expect(lines[0]).toMatch(/^Student ID,Last Name,Given Name,Email/);
    for (const r of mockRecords.filter(r => r.course === 'BSIT')) expect(text).toContain(`${r.studentId},${r.lastName},`);
    expect(text).not.toMatch(/,BEED,|,BSOA,/);
    expect(filename).toMatch(/^OMSC_Alumni_BSIT_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('export follows the active filters', async () => {
    render(<AlumniRecords userRole="admin" />);
    await userEvent.setup().selectOptions(selects()[2], 'Unemployed');
    const { text, filename } = await exportCsv();
    const rows = text.slice(1).split('\r\n').slice(1);
    expect(rows.length).toBe(mockRecords.filter(r => r.status === 'Unemployed').length);
    expect(rows.every(r => r.includes(',Unemployed,'))).toBe(true);
    expect(filename).toContain('All Courses');
  });

  it('FIXED: a line break inside a company name (record csv-36) stays on one CSV line', async () => {
    render(<AlumniRecords userRole="admin.bsit" />);
    const { text } = await exportCsv();
    expect(text.slice(1).split('\r\n').length - 1).toBe(mockRecords.filter(r => r.course === 'BSIT').length);
    expect(text).toContain('Crowd1 Asia Pacific LTD Online Digital Networking');
  });

  it('FIXED: every row has exactly 18 columns, even with commas in company/job names', async () => {
    render(<AlumniRecords userRole="admin" />);
    const { text } = await exportCsv();
    const rows = parseCsv(text.slice(1));
    expect(rows.length - 1).toBe(mockRecords.length);
    for (const row of rows) expect(row).toHaveLength(18);
  });

  it('FIXED: company names with commas and suggestions keep their original text', async () => {
    render(<AlumniRecords userRole="admin" />);
    const { text } = await exportCsv();
    const rows = parseCsv(text.slice(1));
    const r3 = rows.find(r => r[0] === mockRecords.find(m => m.id === 'csv-3')!.studentId)!;
    expect(r3[14]).toBe('House technology industries pte., Ltd.'.replace(', ', ',  '));
    const withSug = mockRecords.find(r => r.suggestions && r.suggestions.includes(','));
    if (withSug) expect(rows.find(r => r[0] === withSug.studentId)![17]).toBe(withSug.suggestions);
  });
});
