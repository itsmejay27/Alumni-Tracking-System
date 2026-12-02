import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '@/app/App';

async function loginAs(email: string, password: string) {
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByPlaceholderText('your.email@omsc.edu.ph'), email);
  await user.type(screen.getByPlaceholderText('••••••••'), password);
  await user.click(screen.getByRole('button', { name: /sign in/i }));
  return user;
}

describe('App', () => {
  it('shows admin navigation and analytics after super admin login', async () => {
    await loginAs('admin@omsc.edu.ph', 'admin123');
    expect(screen.getByText('Analytics Dashboard')).toBeInTheDocument();
    expect(screen.getAllByText('Alumni Records').length).toBeGreaterThan(0);
    expect(screen.queryByText('Tracer Survey Form')).not.toBeInTheDocument();
  });

  it('shows alumni navigation and derives name from email', async () => {
    await loginAs('maria.santos@omsc.edu.ph', 'pw');
    expect(screen.getAllByText('Tracer Survey Form').length).toBeGreaterThan(0);
    expect(screen.queryByText('Alumni Records')).not.toBeInTheDocument();
    expect(screen.getAllByText('MARIA SANTOS').length).toBeGreaterThan(0);
  });

  it('persists the profile to localStorage', async () => {
    await loginAs('maria.santos@omsc.edu.ph', 'pw');
    const saved = JSON.parse(localStorage.getItem('profile_maria.santos@omsc.edu.ph')!);
    expect(saved.givenName).toBe('MARIA');
    expect(saved.role).toBe('alumni');
  });

  it('restores a saved profile on login', async () => {
    localStorage.setItem('profile_x@omsc.edu.ph', JSON.stringify({ givenName: 'SAVED', lastName: 'USER', role: 'alumni' }));
    await loginAs('x@omsc.edu.ph', 'pw');
    expect(screen.getAllByText('SAVED USER').length).toBeGreaterThan(0);
  });

  it('returns to login page on sign out', async () => {
    const user = await loginAs('admin@omsc.edu.ph', 'admin123');
    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});
