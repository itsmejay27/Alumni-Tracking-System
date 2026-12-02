import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('@/lib/supabase', async () => (await import('../mocks/supabase')).mockModule());
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db, resetDb, supabase } from '../mocks/supabase';
import { LoginPage } from '@/app/components/LoginPage';

beforeEach(() => resetDb());

const open = (mode: 'signin' | 'signup' | 'reset' = 'signin') => {
  const onClose = vi.fn();
  render(<LoginPage initialMode={mode} onClose={onClose} onPasswordRecovery={vi.fn()} />);
  return { user: userEvent.setup(), onClose };
};
const submitBtn = (name: RegExp) => screen.getByRole('button', { name });
const passwords = () => document.querySelectorAll('input[type=password]') as NodeListOf<HTMLInputElement>;

async function signIn(email: string, pw: string) {
  const { user } = open('signin');
  await user.type(screen.getByPlaceholderText('you@example.com'), email);
  await user.type(passwords()[0], pw);
  await user.click(submitBtn(/^sign in$/i));
  return user;
}

describe('Sign in', () => {
  it('signs in with a lower-cased, trimmed email and resets the wrong-password count', async () => {
    await signIn('  Juan@Mail.COM ', 'Secret123!');
    await waitFor(() => expect(supabase.auth.signInWithPassword).toHaveBeenCalled());
    expect(supabase.auth.signInWithPassword.mock.calls[0][0]).toMatchObject({ email: 'juan@mail.com', password: 'Secret123!' });
    expect(supabase.rpc).toHaveBeenCalledWith('login_succeeded');
  });

  it('checks the lock first and refuses a locked account without trying the password', async () => {
    db.rpc.login_lock_status = { data: new Date(Date.now() + 30 * 60000).toISOString() };
    await signIn('juan@mail.com', 'anything');
    expect(await screen.findByText(/Too many wrong passwords\. This account is locked until/)).toBeInTheDocument();
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('a wrong password records a failed try and shows how many tries are left', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'Invalid login credentials' } });
    db.rpc.login_failed = { data: { attemptsLeft: 2, lockedUntil: null } };
    await signIn('juan@mail.com', 'wrong');
    expect(await screen.findByText('Incorrect email or password. 2 tries left before the account is locked for 30 minutes.')).toBeInTheDocument();
    expect(supabase.rpc).toHaveBeenCalledWith('login_failed', { p_email: 'juan@mail.com' });
  });

  it('uses "1 try left" on the last attempt', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'Invalid login credentials' } });
    db.rpc.login_failed = { data: { attemptsLeft: 1 } };
    await signIn('juan@mail.com', 'wrong');
    expect(await screen.findByText(/1 try left before the account is locked/)).toBeInTheDocument();
  });

  it('the third wrong password locks the account for 30 minutes', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'Invalid login credentials' } });
    db.rpc.login_failed = { data: { attemptsLeft: 0, lockedUntil: new Date(Date.now() + 30 * 60000).toISOString() } };
    await signIn('juan@mail.com', 'wrong');
    expect(await screen.findByText(/This account is locked until/)).toBeInTheDocument();
  });

  it('a deactivated account gets a clear message', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'User is banned', code: 'user_banned' } });
    await signIn('juan@mail.com', 'pw');
    expect(await screen.findByText(/This account has been deactivated/)).toBeInTheDocument();
  });

  it('an unverified email moves to the code step', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'Email not confirmed' } });
    await signIn('juan@mail.com', 'pw');
    expect(await screen.findByText(/Your email is not verified yet/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('000000')).toBeInTheDocument();
  });

  it('a network failure shows a readable message', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { message: 'Failed to fetch' } });
    await signIn('juan@mail.com', 'pw');
    expect(await screen.findByText(/Could not sign in\. Please check your internet connection/)).toBeInTheDocument();
  });

  it('the show-password button reveals the password', async () => {
    const { user } = open('signin');
    const pw = passwords()[0];
    await user.click(screen.getAllByRole('button', { name: 'Show password' })[0]);
    expect(pw.type).toBe('text');
  });

  it('links to sign-up and forgot password', async () => {
    const { user } = open('signin');
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(screen.getByText('Forgot password')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: 'Create an alumni account' }));
    expect(screen.getByText('Create your account')).toBeInTheDocument();
  });
});

describe('Sign up (only graduates in the records)', () => {
  async function fill(over: Partial<Record<'given' | 'last' | 'birth' | 'sex' | 'email' | 'pw' | 'pw2', string>> = {}, agree = true) {
    const { user } = open('signup');
    const v = { given: 'Juan', last: 'Dela Cruz', birth: '2000-04-20', sex: 'Male', email: 'juan@mail.com', pw: 'Strong#Pass123', pw2: 'Strong#Pass123', ...over };
    if (v.given) await user.type(screen.getByPlaceholderText('Juan'), v.given);
    if (v.last) await user.type(screen.getByPlaceholderText('Dela Cruz'), v.last);
    const date = document.querySelector('input[type=date]') as HTMLInputElement;
    if (v.birth) await user.type(date, v.birth);
    if (v.sex) await user.selectOptions(screen.getByRole('combobox'), v.sex);
    await user.type(screen.getByPlaceholderText('you@example.com'), v.email);
    await user.type(passwords()[0], v.pw);
    await user.type(passwords()[1], v.pw2);
    if (agree) await user.click(document.querySelector('input[type=checkbox]') as HTMLInputElement);
    await user.click(submitBtn(/^create account$/i));
    return user;
  }

  it('a matching graduate gets an account and is asked for the 6-digit email code', async () => {
    db.rpc.check_alumni = { data: 'ok' };
    await fill();
    await waitFor(() => expect(supabase.auth.signUp).toHaveBeenCalled());
    expect(supabase.rpc).toHaveBeenCalledWith('check_alumni', { p_given: 'Juan', p_last: 'Dela Cruz', p_birth: '2000-04-20', p_sex: 'Male' });
    expect(supabase.auth.signUp.mock.calls[0][0]).toMatchObject({ email: 'juan@mail.com', options: { data: { given_name: 'Juan', last_name: 'Dela Cruz', birth_date: '2000-04-20', sex: 'Male' } } });
    expect(await screen.findByPlaceholderText('000000')).toBeInTheDocument();
  });

  it('details that match no graduate are refused with instructions', async () => {
    db.rpc.check_alumni = { data: 'not_found' };
    await fill();
    expect(await screen.findByText(/couldn't find a graduate with this name, birthday and sex/)).toBeInTheDocument();
    expect(screen.getByText(/contact your program chair or the Alumni Affairs Office/)).toBeInTheDocument();
    expect(supabase.auth.signUp).not.toHaveBeenCalled();
  });

  it('a graduate who already has an account is told to sign in', async () => {
    db.rpc.check_alumni = { data: 'taken' };
    await fill();
    expect(await screen.findByText(/An account already exists for this graduate/)).toBeInTheDocument();
  });

  it('weak passwords are refused', async () => {
    await fill({ pw: 'password', pw2: 'password' });
    expect(await screen.findByText(/Please choose a stronger password/)).toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalledWith('check_alumni', expect.anything());
  });

  it('passwords must match', async () => {
    await fill({ pw2: 'Strong#Pass124' });
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('the Terms of Use and Privacy Policy must be accepted', async () => {
    await fill({}, false);
    expect(await screen.findByText(/Please agree to the Terms of Use and Privacy Policy/)).toBeInTheDocument();
  });

  it('shows the password strength meter while typing', async () => {
    const { user } = open('signup');
    await user.type(passwords()[0], 'abc');
    expect(screen.getByText('Weak')).toBeInTheDocument();
    await user.clear(passwords()[0]);
    await user.type(passwords()[0], 'Strong#Pass123');
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });
});

describe('Email code and password reset', () => {
  it('the verification code is checked with the server', async () => {
    db.rpc.check_alumni = { data: 'ok' };
    const { user } = open('signup');
    await user.type(screen.getByPlaceholderText('Juan'), 'Juan');
    await user.type(screen.getByPlaceholderText('Dela Cruz'), 'Cruz');
    await user.type(document.querySelector('input[type=date]') as HTMLInputElement, '2000-04-20');
    await user.selectOptions(screen.getByRole('combobox'), 'Male');
    await user.type(screen.getByPlaceholderText('you@example.com'), 'juan@mail.com');
    await user.type(passwords()[0], 'Strong#Pass123');
    await user.type(passwords()[1], 'Strong#Pass123');
    await user.click(document.querySelector('input[type=checkbox]') as HTMLInputElement);
    await user.click(submitBtn(/^create account$/i));
    const code = await screen.findByPlaceholderText('000000');
    supabase.auth.verifyOtp.mockResolvedValueOnce({ data: {}, error: { message: 'expired' } });
    await user.type(code, '123456');
    await user.click(submitBtn(/verify email/i));
    expect(await screen.findByText(/That code is wrong or has expired/)).toBeInTheDocument();
    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'juan@mail.com', token: '123456', type: 'email' });
  });

  it('forgot password sends a code to the email', async () => {
    const { user } = open('reset');
    await user.type(screen.getByPlaceholderText('you@example.com'), 'Juan@Mail.com');
    await user.click(submitBtn(/send code/i));
    await waitFor(() => expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalled());
    expect(supabase.auth.resetPasswordForEmail.mock.calls[0][0]).toBe('juan@mail.com');
    expect(await screen.findByPlaceholderText('000000')).toBeInTheDocument();
  });
});
