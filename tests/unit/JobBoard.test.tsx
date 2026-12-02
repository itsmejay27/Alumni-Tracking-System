import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JobBoard } from '@/app/components/JobBoard';

const count = () => Number(screen.getByText(/job opportunities available/).textContent!.match(/\d+/)![0]);

describe('Job Board', () => {
  it('shows all 5 jobs by default', () => {
    render(<JobBoard userRole="alumni" />);
    expect(count()).toBe(5);
  });

  it.each([
    ['Full-time', 4],
    ['Part-time', 0],
    ['Contract', 0],
    ['Internship', 1],
  ])('filter "%s" shows %i jobs', async (label, n) => {
    const user = userEvent.setup();
    render(<JobBoard userRole="alumni" />);
    await user.click(screen.getByRole('button', { name: label }));
    expect(count()).toBe(n);
    await user.click(screen.getByRole('button', { name: 'All Jobs' }));
    expect(count()).toBe(5);
  });

  it('"Show more" reveals requirements and contact email, "Show less" hides them', async () => {
    const user = userEvent.setup();
    render(<JobBoard userRole="alumni" />);
    expect(screen.queryByText('careers@techhub.ph')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Show more' })[0]);
    expect(screen.getByText('careers@techhub.ph')).toBeInTheDocument();
    expect(screen.getByText(/Knowledge of JavaScript, React/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText('careers@techhub.ph')).not.toBeInTheDocument();
  });

  it('shows salary only for jobs that have one', () => {
    render(<JobBoard userRole="alumni" />);
    expect(screen.getByText('₱30,000 - ₱45,000/month')).toBeInTheDocument();
    expect(screen.getAllByText(/₱/).length).toBe(4); // internship has no salary
  });

  it('"Post a Job" opens the form and "Cancel" closes it', async () => {
    const user = userEvent.setup();
    render(<JobBoard userRole="admin" />);
    await user.click(screen.getByRole('button', { name: /post a job/i }));
    expect(screen.getByText('Post a Job Opportunity')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    expect(screen.queryByText('Post a Job Opportunity')).not.toBeInTheDocument();
  });

  it('form will not submit while required fields are empty', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<JobBoard userRole="admin" />);
    await user.click(screen.getByRole('button', { name: /post a job/i }));
    await user.click(screen.getByRole('button', { name: 'Post Job' }));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Post a Job Opportunity')).toBeInTheDocument();
  });

  async function fillAndPost() {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<JobBoard userRole="admin" />);
    await user.click(screen.getByRole('button', { name: /post a job/i }));
    await user.type(screen.getByPlaceholderText('e.g. Software Engineer'), 'QA Tester');
    await user.type(screen.getByPlaceholderText('e.g. TechHub Philippines'), 'Mindoro Soft');
    await user.type(screen.getByPlaceholderText('e.g. Manila, Philippines'), 'Mamburao');
    await user.type(screen.getByPlaceholderText('e.g. hr@company.com'), 'hr@mindoro.ph');
    await user.type(screen.getByPlaceholderText(/Describe the job role/), 'Test apps');
    await user.type(screen.getByPlaceholderText(/List requirements/), 'BSIT grad');
    await user.click(screen.getByRole('button', { name: 'Post Job' }));
    return alertSpy;
  }

  it('a complete form submits and closes', async () => {
    const alertSpy = await fillAndPost();
    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/submitted/i));
    expect(screen.queryByText('Post a Job Opportunity')).not.toBeInTheDocument();
  });

  it.fails('KNOWN BUG: a posted job does not appear in the list (it is never saved)', async () => {
    await fillAndPost();
    expect(screen.getByText('QA Tester')).toBeInTheDocument();
  });

  it.fails('KNOWN BUG: alumni accounts can see the "Post a Job" button (no role check)', () => {
    render(<JobBoard userRole="alumni" />);
    expect(screen.queryByRole('button', { name: /post a job/i })).not.toBeInTheDocument();
  });
});
