import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Announcements } from '@/app/components/Announcements';

describe('Announcements', () => {
  it('alumni cannot post announcements', () => {
    render(<Announcements userRole="alumni" />);
    expect(screen.queryByRole('button', { name: /post announcement/i })).not.toBeInTheDocument();
  });

  it('admin can post a new announcement', async () => {
    const user = userEvent.setup();
    render(<Announcements userRole="admin" />);
    await user.click(screen.getByRole('button', { name: /post announcement/i }));
    await user.type(screen.getByPlaceholderText(/Grand Alumni Homecoming/i), 'Test Notice 123');
    await user.type(document.querySelector('textarea')!, 'Body text');
    await user.click(screen.getAllByRole('button').find(b => b.getAttribute('type') === 'submit')!);
    expect(screen.getByText('Test Notice 123')).toBeInTheDocument();
  });
});
