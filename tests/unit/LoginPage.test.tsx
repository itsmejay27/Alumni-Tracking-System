import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginPage } from '@/app/components/LoginPage';

async function login(email: string, password: string) {
  const onLogin = vi.fn();
  render(<LoginPage onLogin={onLogin} />);
  const user = userEvent.setup();
  await user.type(screen.getByPlaceholderText('your.email@omsc.edu.ph'), email);
  await user.type(screen.getByPlaceholderText('••••••••'), password);
  await user.click(screen.getByRole('button', { name: /sign in/i }));
  return onLogin;
}

describe('LoginPage', () => {
  it.each([
    ['admin@omsc.edu.ph', 'admin', 'admin123'],
    ['admin.beed@omsc.edu.ph', 'admin.beed', 'beed123'],
    ['admin.bsit@omsc.edu.ph', 'admin.bsit', 'bsit123'],
    ['admin.bsba-fm@omsc.edu.ph', 'admin.bsba-fm', 'bsbafm123'],
    ['admin.bsba-om@omsc.edu.ph', 'admin.bsba-om', 'bsbaom123'],
    ['admin.bsoa@omsc.edu.ph', 'admin.bsoa', 'bsoa123'],
  ])('logs in %s as role %s', async (email, role, pw) => {
    const onLogin = await login(email, pw);
    expect(onLogin).toHaveBeenCalledWith(role, email);
  });

  it('normalises email case and whitespace', async () => {
    const onLogin = await login('  ADMIN@OMSC.EDU.PH ', 'admin123');
    expect(onLogin).toHaveBeenCalledWith('admin', 'admin@omsc.edu.ph');
  });

  it('logs in any @omsc.edu.ph address as alumni', async () => {
    const onLogin = await login('juan.delacruz@omsc.edu.ph', 'anything');
    expect(onLogin).toHaveBeenCalledWith('alumni', 'juan.delacruz@omsc.edu.ph');
  });

  it.each(['admin@omsc.edu.ph', 'admin.bsit@omsc.edu.ph', 'admin.beed@omsc.edu.ph'])
  ('FIXED: %s with a wrong password is rejected (no alumni fallback)', async (email) => {
    const onLogin = await login(email, 'wrong');
    expect(onLogin).not.toHaveBeenCalled();
    expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
  });

  it('rejects non-institutional emails', async () => {
    const onLogin = await login('someone@gmail.com', 'pw');
    expect(onLogin).not.toHaveBeenCalled();
    expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
  });
});
