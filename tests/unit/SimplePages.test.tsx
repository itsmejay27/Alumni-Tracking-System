import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Home } from '@/app/components/Home';
import { Contact } from '@/app/components/Contact';
import { CollegeOfficialsDirectory } from '@/app/components/CollegeOfficialsDirectory';

describe('Home page', () => {
  it('shows the tracer study introduction and confidentiality notice', () => {
    render(<Home onStartSurvey={vi.fn()} />);
    expect(screen.getByText('Tracer Study Introduction')).toBeInTheDocument();
    expect(screen.getByText(/strictly confidential/)).toBeInTheDocument();
    expect(screen.getByAltText('OMSC Logo')).toBeInTheDocument();
  });
  it('"Go to Profile Form" starts the survey', async () => {
    const onStart = vi.fn();
    render(<Home onStartSurvey={onStart} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /go to profile form/i }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});

describe('Contact page', () => {
  it('shows email, phone, address and registrar contact', () => {
    render(<Contact />);
    expect(screen.getByText('alumni.affairs@omsc.edu.ph')).toBeInTheDocument();
    expect(screen.getByText('+63 (043) 491-1436')).toBeInTheDocument();
    expect(screen.getByText(/Labangan, San Jose, Occidental Mindoro/)).toBeInTheDocument();
    expect(screen.getByText('registrar@omsc.edu.ph')).toBeInTheDocument();
  });
  it('website link opens safely in a new tab', () => {
    render(<Contact />);
    const link = screen.getByRole('link', { name: 'www.omsc.edu.ph' });
    expect(link).toHaveAttribute('href', 'https://www.omsc.edu.ph');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});

describe('College Officials directory', () => {
  it('lists the director and all 5 program chairs', () => {
    render(<CollegeOfficialsDirectory />);
    for (const role of ['Director of Alumni Affairs', 'BSIT Program Chair', 'BEED Program Chair', 'BSOA Program Chair',
      'BSBA Financial Management Chair', 'BSBA Operations Management Chair']) {
      expect(screen.getByText(role)).toBeInTheDocument();
    }
    expect(screen.getByText('DIRECTOR')).toBeInTheDocument();
  });
  it('shows initials for each official', () => {
    render(<CollegeOfficialsDirectory />);
    expect(screen.getByText('DCC')).toBeInTheDocument(); // Dr. Carlo Carlo
  });
});
