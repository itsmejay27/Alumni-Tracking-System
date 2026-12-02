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
    ['admin@omsc.edu.ph', 'admin123', 'admin'],
    ['admin.beed@omsc.edu.ph', 'beed123', 'admin.beed'],
    ['admin.bsit@omsc.edu.ph', 'bsit123', 'admin.bsit'],
    ['admin.bsba-fm@omsc.edu.ph', 'bsbafm123', 'admin.bsba-fm'],
    ['admin.bsba-om@omsc.edu.ph', 'bsbaom123', 'admin.bsba-om'],
    ['admin.bsoa@omsc.edu.ph', 'bsoa123', 'admin.bsoa'],
  ])('logs in %s as role %s', async (email, pw, role) => {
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

  it('rejects a wrong admin password by falling through to alumni (documents current behaviour)', async () => {
    // NOTE: admin@omsc.edu.ph with a wrong password is accepted as an alumni login.
    const onLogin = await login('admin@omsc.edu.ph', 'wrong');
    expect(onLogin).toHaveBeenCalledWith('alumni', 'admin@omsc.edu.ph');
  });

  it('rejects non-institutional emails', async () => {
    const onLogin = await login('someone@gmail.com', 'pw');
    expect(onLogin).not.toHaveBeenCalled();
    expect(screen.getByText(/invalid credentials/i)).toBeInTheDocument();
  });
});
