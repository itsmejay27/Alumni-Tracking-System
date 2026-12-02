import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { Settings } from '@/app/components/Settings';

const user0 = {
  email: 'a@omsc.edu.ph', role: 'alumni', givenName: 'ANA', lastName: 'REYES', middleName: '',
  mobileNo: '09170000000', presentAddress: 'x', permanentAddress: 'x', sex: 'Female' as const,
  dateOfBirth: '2000-01-01', civilStatus: 'Single' as const, facebookName: 'Ana Reyes',
};
const fileInput = () => document.querySelector('input[type=file]') as HTMLInputElement;

describe('Settings - profile validation', () => {
  it('requires first and last name', async () => {
    const err = vi.spyOn(toast, 'error');
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<Settings currentUser={user0} onUpdateProfile={onUpdate} />);
    container.querySelector('form')!.noValidate = true;
    await user.clear(screen.getByPlaceholderText('e.g. DELA CRUZ'));
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/names are strictly required/));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('rejects an email without "@"', async () => {
    const err = vi.spyOn(toast, 'error');
    const user = userEvent.setup();
    const { container } = render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    const email = screen.getByPlaceholderText('name@omsc.edu.ph') as HTMLInputElement;
    await user.clear(email); await user.type(email, 'not-an-email');
    // bypass the browser's own type=email check to test the app's own validation
    container.querySelector('form')!.noValidate = true;
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/valid institutional email/));
  });

  it('shows initials when there is no picture', () => {
    render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    expect(screen.getByText('AR')).toBeInTheDocument();
  });

  it('save button is disabled while saving', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /save/i });
    await user.click(btn);
    expect(btn).toBeDisabled();
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(btn).not.toBeDisabled();
    vi.useRealTimers();
  });
});

describe('Settings - profile picture', () => {
  it('uploading an image shows it and offers "Reset Picture"', async () => {
    const user = userEvent.setup();
    render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    await user.upload(fileInput(), new File(['img'], 'me.png', { type: 'image/png' }));
    await waitFor(() => expect(screen.getByAltText('Profile Avatar').getAttribute('src')).toMatch(/^data:image\/png/));
    await user.click(screen.getByRole('button', { name: 'Reset Picture' }));
    expect(screen.queryByAltText('Profile Avatar')).not.toBeInTheDocument();
  });

  it('rejects images over 25 MB', async () => {
    const err = vi.spyOn(toast, 'error');
    const user = userEvent.setup();
    render(<Settings currentUser={user0} onUpdateProfile={vi.fn()} />);
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
    await user.upload(fileInput(), big);
    expect(err).toHaveBeenCalledWith(expect.stringMatching(/25 MB/));
    expect(screen.queryByAltText('Profile Avatar')).not.toBeInTheDocument();
  });

  it('saved picture is passed to the profile', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onUpdate = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Settings currentUser={user0} onUpdateProfile={onUpdate} />);
    await user.upload(fileInput(), new File(['img'], 'me.png', { type: 'image/png' }));
    await waitFor(() => screen.getByAltText('Profile Avatar'));
    await user.click(screen.getByRole('button', { name: /save/i }));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(onUpdate.mock.calls[0][0].avatarUrl).toMatch(/^data:image\/png/);
    vi.useRealTimers();
  });
});
