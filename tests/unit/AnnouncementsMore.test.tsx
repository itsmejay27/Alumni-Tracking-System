import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Announcements } from '@/app/components/Announcements';

const titles = () => screen.queryAllByRole('heading', { level: 3 }).map(h => h.textContent);
const HOMECOMING = 'OMSC Annual Grand Alumni Homecoming 2026';
const TECH = 'Upcoming Tech Seminar: Industry Expectations for IT Graduates';
const ADVISORY = 'Curriculum Advisory Board Meeting: Call for Alumni Delegates';

async function post(user: ReturnType<typeof userEvent.setup>, title: string, target?: string) {
  await user.click(screen.getByRole('button', { name: /post announcement/i }));
  await user.type(screen.getByPlaceholderText(/Grand Alumni Homecoming/i), title);
  await user.type(document.querySelector('textarea')!, 'Body');
  if (target) {
    const sel = screen.getAllByRole('combobox').find(s => [...(s as HTMLSelectElement).options].some(o => o.value === 'BSOA'))!;
    await user.selectOptions(sel, target);
  }
  await user.click(screen.getAllByRole('button').find(b => b.getAttribute('type') === 'submit')!);
}

describe('Announcements - visibility', () => {
  it('super admin and alumni see all 3 announcements', () => {
    render(<Announcements userRole="admin" />);
    expect(screen.getByText(HOMECOMING)).toBeInTheDocument();
    expect(screen.getByText(TECH)).toBeInTheDocument();
    expect(screen.getByText(ADVISORY)).toBeInTheDocument();
  });

  it('BSIT chair sees general + BSIT announcements, not BEED-only ones', () => {
    render(<Announcements userRole="admin.bsit" />);
    expect(screen.getByText(HOMECOMING)).toBeInTheDocument();
    expect(screen.getByText(TECH)).toBeInTheDocument();
    expect(screen.queryByText(ADVISORY)).not.toBeInTheDocument();
  });

  it('BSOA chair only sees general announcements', () => {
    render(<Announcements userRole="admin.bsoa" />);
    expect(screen.getByText(HOMECOMING)).toBeInTheDocument();
    expect(screen.queryByText(TECH)).not.toBeInTheDocument();
  });

  it('course-specific notices show a "COURSE ONLY" tag', () => {
    render(<Announcements userRole="admin" />);
    expect(screen.getByText('BSIT ONLY')).toBeInTheDocument();
    expect(screen.getByText('BEED ONLY')).toBeInTheDocument();
  });
});

describe('Announcements - posting and deleting', () => {
  it('alumni have no Delete buttons', () => {
    render(<Announcements userRole="alumni" />);
    expect(screen.queryByRole('button', { name: /delete notice/i })).not.toBeInTheDocument();
  });

  it('admin can delete an announcement', async () => {
    render(<Announcements userRole="admin" />);
    await userEvent.setup().click(screen.getAllByRole('button', { name: /delete notice/i })[0]);
    expect(screen.queryByText(HOMECOMING)).not.toBeInTheDocument();
    expect(screen.getByText(TECH)).toBeInTheDocument();
  });

  it('deleting everything shows "No Announcements"', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin" />);
    for (let i = 0; i < 3; i++) await user.click(screen.getAllByRole('button', { name: /delete notice/i })[0]);
    expect(screen.getByText('No Announcements')).toBeInTheDocument();
  });

  it('new post appears at the top with author and course tag', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin" />);
    await post(user, 'BSOA Job Fair', 'BSOA');
    expect(screen.getByText('BSOA Job Fair')).toBeInTheDocument();
    expect(screen.getByText('BSOA ONLY')).toBeInTheDocument();
    expect(screen.getAllByText('Super Admin Admin').length).toBeGreaterThan(0);
  });

  it('course chair posts are signed with their course', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin.bsit" />);
    await post(user, 'IT Meetup');
    expect(screen.getByText('IT Meetup')).toBeInTheDocument();
    expect(screen.getAllByText('BSIT Admin').length).toBeGreaterThan(0);
  });

  it('cancel closes the form without posting', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin" />);
    await user.click(screen.getByRole('button', { name: /post announcement/i }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Post New Announcement')).not.toBeInTheDocument();
  });

  it('FIXED: after a delete, deleting a new post removes only that post', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin" />);
    await user.click(screen.getAllByRole('button', { name: /delete notice/i })[0]); // removes id 1 -> 2 left
    await post(user, 'New Notice');                                                    // gets id "3" (duplicate)
    await user.click(screen.getAllByRole('button', { name: /delete notice/i })[0]);    // delete the new one
    expect(screen.getByText(ADVISORY)).toBeInTheDocument();                           // id 3 should survive
    expect(screen.queryByText('New Notice')).not.toBeInTheDocument();
    expect(screen.getByText(TECH)).toBeInTheDocument();
  });
});
