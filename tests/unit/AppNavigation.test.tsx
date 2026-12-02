import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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
const sidebar = () => within(document.querySelector('aside')!);

describe('App - every admin page opens', () => {
  it.each([
    ['Analytics', 'Analytics Dashboard'],
    ['Alumni Records', 'College Alumni Registry'],
    ['Announcements', 'Announcements & Events'],
    ['Job Board', 'Job Board'],
    ['Settings', 'Account Settings'],
  ])('admin menu "%s" shows "%s"', async (menu, heading) => {
    const user = await loginAs('admin@omsc.edu.ph', 'admin123');
    await user.click(sidebar().getByRole('button', { name: menu }));
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
  });
});

describe('App - every alumni page opens', () => {
  it.each([
    ['Home', 'Occidental Mindoro State College'],
    ['Tracer Survey Form', 'My Alumni Profile'],
    ['College Officials', 'College Officials Directory'],
    ['Announcements', 'Announcements & Events'],
    ['Job Board', 'Job Board'],
    ['Contact Us', 'Contact Us'],
    ['Settings', 'Account Settings'],
  ])('alumni menu "%s" shows "%s"', async (menu, heading) => {
    const user = await loginAs('juan.cruz@omsc.edu.ph', 'pw');
    await user.click(sidebar().getByRole('button', { name: menu }));
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('Home "Go to Profile Form" button opens the Tracer Survey', async () => {
    const user = await loginAs('juan.cruz@omsc.edu.ph', 'pw');
    await user.click(screen.getByRole('button', { name: /go to profile form/i }));
    expect(screen.getByRole('heading', { name: 'My Alumni Profile' })).toBeInTheDocument();
  });

  it('alumni cannot reach admin pages (no Analytics / Records in menu)', async () => {
    await loginAs('juan.cruz@omsc.edu.ph', 'pw');
    expect(sidebar().queryByRole('button', { name: 'Analytics' })).not.toBeInTheDocument();
    expect(sidebar().queryByRole('button', { name: 'Alumni Records' })).not.toBeInTheDocument();
  });
});

describe('App - roles and layout', () => {
  it.each([
    ['admin@omsc.edu.ph', 'admin123', 'JOSUE DELFIN', 'Campus Director'],
    ['admin.bsit@omsc.edu.ph', 'bsit123', 'KARESA FAYE ZABALA', 'IT Program Chair'],
    ['admin.beed@omsc.edu.ph', 'beed123', 'DR. JOHN SMITH', 'BEED Program Chair'],
    ['admin.bsoa@omsc.edu.ph', 'bsoa123', 'PROF. ELENA CRUZ', 'BSOA Program Chair'],
  ])('%s shows name "%s" and title "%s"', async (email, pw, name, title) => {
    await loginAs(email, pw);
    expect(sidebar().getByText(name)).toBeInTheDocument();
    expect(sidebar().getByText(title)).toBeInTheDocument();
  });

  it('alumni without a dot in the email get last name "ALUMNI"', async () => {
    await loginAs('juan@omsc.edu.ph', 'pw');
    expect(sidebar().getByText('JUAN ALUMNI')).toBeInTheDocument();
    expect(sidebar().getByText('OMSC Graduate')).toBeInTheDocument();
  });

  it('sidebar collapses and expands', async () => {
    const user = await loginAs('admin@omsc.edu.ph', 'admin123');
    const aside = document.querySelector('aside')!;
    expect(aside.className).toContain('w-64');
    const toggle = aside.querySelector('button.absolute') as HTMLButtonElement;
    await user.click(toggle);
    expect(aside.className).toContain('w-20');
    expect(sidebar().queryByText('Sign Out')).not.toBeInTheDocument();
    await user.click(toggle);
    expect(aside.className).toContain('w-64');
  });

  it('mobile menu opens, navigates and closes', async () => {
    const user = await loginAs('juan.cruz@omsc.edu.ph', 'pw');
    await user.click(document.querySelector('header button') as HTMLButtonElement);
    expect(screen.getByText('OMSC Navigation')).toBeInTheDocument();
    const drawer = within(screen.getByText('OMSC Navigation').closest('aside')!);
    await user.click(drawer.getByRole('button', { name: 'Contact Us' }));
    expect(screen.queryByText('OMSC Navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contact Us' })).toBeInTheDocument();
  });

  it('profile edits in Settings show in the sidebar and survive logout/login', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = await loginAs('juan.cruz@omsc.edu.ph', 'pw');
    await user.click(sidebar().getByRole('button', { name: 'Settings' }));
    const given = screen.getByPlaceholderText('e.g. JUAN');
    await user.clear(given); await user.type(given, 'pedro');
    await user.click(screen.getByRole('button', { name: /save/i }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(sidebar().getByText('PEDRO CRUZ')).toBeInTheDocument();
    await user.click(sidebar().getByRole('button', { name: /sign out/i }));
    await user.type(screen.getByPlaceholderText('your.email@omsc.edu.ph'), 'juan.cruz@omsc.edu.ph');
    await user.type(screen.getByPlaceholderText('••••••••'), 'pw');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(sidebar().getByText('PEDRO CRUZ')).toBeInTheDocument();
    vi.useRealTimers();
  });
});
