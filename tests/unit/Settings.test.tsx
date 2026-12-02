import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { Settings } from '@/app/components/Settings';

const user0 = {
  email: 'a@omsc.edu.ph', role: 'alumni', givenName: 'A', lastName: 'B', middleName: '',
  mobileNo: '09170000000', presentAddress: 'x', permanentAddress: 'x', sex: 'Male' as const,
  dateOfBirth: '2000-01-01', civilStatus: 'Single' as const, facebookName: 'A B',
};

describe('Settings', () => {
  async function changePassword(newPw: string, confirm: string) {
    const user = userEvent.setup();
    render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /account security/i }));
    await user.type(screen.getByPlaceholderText('Enter current password'), 'old');
    await user.type(screen.getByPlaceholderText('Minimum 6 characters'), newPw);
    await user.type(screen.getByPlaceholderText('Re-type new password'), confirm);
    await user.click(screen.getByRole('button', { name: /update password/i }));
  }

  it('rejects passwords shorter than 6 characters', async () => {
    const err = vi.spyOn(toast, 'error');
    await changePassword('abc', 'abc');
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/at least 6/));
  });

  it('rejects mismatched passwords', async () => {
    const err = vi.spyOn(toast, 'error');
    await changePassword('abcdef', 'abcdeg');
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/do not match/));
  });

  it('accepts a valid password change', async () => {
    const ok = vi.spyOn(toast, 'success');
    await changePassword('abcdef', 'abcdef');
    expect(ok).toHaveBeenCalled();
  });

  it('saves profile with names upper-cased', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onUpdate = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Settings currentUser={user0} onUpdateProfile={onUpdate} />);
    const given = screen.getByPlaceholderText('e.g. JUAN');
    await user.clear(given);
    await user.type(given, 'juan');
    await user.click(screen.getByRole('button', { name: /save/i }));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ givenName: 'JUAN' }));
    vi.useRealTimers();
  });
});
