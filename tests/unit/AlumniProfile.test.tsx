import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { AlumniProfile } from '@/app/components/AlumniProfile';

const user0 = {
  email: 'maria.santos@omsc.edu.ph', role: 'alumni', givenName: 'MARIA', lastName: 'SANTOS', middleName: 'REYES',
  mobileNo: '09181112222', presentAddress: 'Mamburao', permanentAddress: 'Mamburao', sex: 'Female' as const,
  dateOfBirth: '1999-03-03', civilStatus: 'Married' as const, facebookName: 'Maria Santos',
};

const submit = () => screen.getAllByRole('button').find(b => b.getAttribute('type') === 'submit')!;
const selectByOption = (opt: string) => screen.getAllByRole('combobox').find(s => [...(s as HTMLSelectElement).options].some(o => o.value === opt)) as HTMLSelectElement;

describe('Tracer Survey Form (AlumniProfile)', () => {
  it('pre-fills the form from the logged-in user', () => {
    render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    expect(screen.getByDisplayValue('MARIA')).toBeInTheDocument();
    expect(screen.getByDisplayValue('SANTOS')).toBeInTheDocument();
    expect(screen.getByDisplayValue('maria.santos@omsc.edu.ph')).toBeInTheDocument();
    expect(screen.getByDisplayValue('09181112222')).toBeInTheDocument();
    expect((screen.getByDisplayValue('Female') as HTMLInputElement).checked).toBe(true);
    expect(selectByOption('Widowed').value).toBe('Married');
  });

  it('has all 5 courses and academic years 2009-2020 to choose from', () => {
    render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    const course = selectByOption('Bachelor of Science in Office Administration (BSOA)');
    expect(course.options.length).toBe(5);
    const years = selectByOption('2009-2010');
    expect(years.options[0].value).toBe('2009-2010');
    expect(years.options[years.options.length - 1].value).toBe('2019-2020');
  });

  it('choosing "Unemployed" disables employment status and hides employer details', async () => {
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    expect(screen.getByText("Employer's Details")).toBeInTheDocument();
    await user.selectOptions(selectByOption('Self-Employed'), 'Unemployed');
    expect(selectByOption('DAILY WAGE')).toBeDisabled();
    expect(screen.queryByText("Employer's Details")).not.toBeInTheDocument();
  });

  it('switching back to "Employed" shows employer details again', async () => {
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    await user.selectOptions(selectByOption('Self-Employed'), 'Unemployed');
    await user.selectOptions(selectByOption('Self-Employed'), 'Employed');
    expect(screen.getByText("Employer's Details")).toBeInTheDocument();
    expect(selectByOption('DAILY WAGE')).not.toBeDisabled();
  });

  it('submitting saves trimmed / upper-cased names and lower-cased email', async () => {
    const onUpdate = vi.fn();
    const ok = vi.spyOn(toast, 'success');
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={onUpdate} />);
    const given = screen.getByDisplayValue('MARIA');
    await user.clear(given); await user.type(given, '  ana  ');
    const email = screen.getByDisplayValue('maria.santos@omsc.edu.ph');
    await user.clear(email); await user.type(email, 'Ana.Santos@OMSC.edu.ph');
    await user.click(submit());
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ givenName: 'ANA', email: 'ana.santos@omsc.edu.ph', sex: 'Female' }));
    expect(ok).toHaveBeenCalled();
    expect(screen.getByText('Record Saved Successfully!')).toBeInTheDocument();
  });

  it('changing sex and civil status is saved', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={onUpdate} />);
    await user.click(screen.getByDisplayValue('Male'));
    await user.selectOptions(selectByOption('Widowed'), 'Widowed');
    await user.click(submit());
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sex: 'Male', civilStatus: 'Widowed' }));
  });

  it('uploading an image shows a preview', async () => {
    const user = userEvent.setup();
    const { container } = render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    const file = new File(['img'], 'me.png', { type: 'image/png' });
    await user.upload(container.querySelector('#avatar-upload') as HTMLInputElement, file);
    await waitFor(() => expect(screen.getByAltText('Avatar').getAttribute('src')).toMatch(/^data:image\/png/));
  });

  it('rejects images larger than 1 GB', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const user = userEvent.setup();
    const { container } = render(<AlumniProfile currentUser={user0} onUpdateProfile={vi.fn()} />);
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 1024 * 1024 * 1024 + 1 });
    await user.upload(container.querySelector('#avatar-upload') as HTMLInputElement, big);
    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/1 GB/));
  });

  it('FIXED: employment, course and feedback answers are saved', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={onUpdate} />);
    await user.selectOptions(selectByOption('Bachelor of Science in Office Administration (BSOA)'), 'Bachelor of Science in Office Administration (BSOA)');
    await user.selectOptions(selectByOption('2009-2010'), '2019-2020');
    await user.selectOptions(selectByOption('Self-Employed'), 'Self-Employed');
    await user.selectOptions(selectByOption('DAILY WAGE'), 'CONTRACTUAL');
    await user.selectOptions(selectByOption('NGO/INGO'), 'Government');
    const org = screen.getByDisplayValue('GlobalCorp Inc. Philippines');
    await user.clear(org); await user.type(org, 'LGU Mamburao');
    await user.click(submit());
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({
      course: 'Bachelor of Science in Office Administration (BSOA)', academicYear: '2019-2020',
      status: 'Self-Employed', employmentStatus: 'CONTRACTUAL', companyType: 'Government', employerName: 'LGU Mamburao',
    }));
    expect(onUpdate.mock.calls[0][0].suggestions).toBeTruthy();
  });

  it('FIXED: unemployed answers clear the employer details', async () => {
    const onUpdate = vi.fn();
    const user = userEvent.setup();
    render(<AlumniProfile currentUser={user0} onUpdateProfile={onUpdate} />);
    await user.selectOptions(selectByOption('Self-Employed'), 'Unemployed');
    await user.click(submit());
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'Unemployed', employerName: '', jobTitle: '' }));
  });

  it('FIXED: saved answers are shown again when the form is reopened', () => {
    render(<AlumniProfile currentUser={{ ...user0, status: 'Unemployed', academicYear: '2010-2011', suggestions: 'More seminars' }} onUpdateProfile={vi.fn()} />);
    expect(selectByOption('Self-Employed').value).toBe('Unemployed');
    expect(selectByOption('2009-2010').value).toBe('2010-2011');
    expect(screen.getByDisplayValue('More seminars')).toBeInTheDocument();
    expect(screen.queryByText("Employer's Details")).not.toBeInTheDocument();
  });
});
