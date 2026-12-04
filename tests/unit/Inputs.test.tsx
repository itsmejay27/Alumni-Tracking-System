import { describe, it, expect } from 'vitest';
import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PhoneInput, isValidMobile } from '@/app/components/PhoneInput';
import { PasswordStrength } from '@/app/components/PasswordStrength';

function Phone({ required = false }) {
  const [v, setV] = useState('');
  return <PhoneInput value={v} onChange={setV} required={required} />;
}

describe('Mobile number field', () => {
  it.each([['09171234567', true], ['9171234567', false], ['0917123456', false], ['08171234567', false], ['091712345678', false]])(
    'isValidMobile(%s) = %s', (v, ok) => expect(isValidMobile(v)).toBe(ok));

  it('accepts digits only, up to 11', async () => {
    render(<Phone />);
    const input = screen.getByPlaceholderText('09XXXXXXXXX') as HTMLInputElement;
    await userEvent.setup().type(input, '09a17-123 4567999');
    expect(input.value).toBe('09171234567');
  });

  it('says what is wrong after leaving the field', async () => {
    const user = userEvent.setup();
    render(<Phone required />);
    const input = screen.getByPlaceholderText('09XXXXXXXXX');
    await user.type(input, '0817');
    await user.tab();
    expect(screen.getByText('Must start with 09')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, '0917');
    await user.tab();
    expect(screen.getByText('4/11 digits')).toBeInTheDocument();
    await user.clear(input);
    await user.tab();
    expect(screen.getByText('Mobile number is required')).toBeInTheDocument();
  });
});

describe('Password strength meter', () => {
  it('hidden when empty', () => {
    const { container } = render(<PasswordStrength password="" />);
    expect(container).toBeEmptyDOMElement();
  });
  it.each([['abc', 'Weak'], ['Password1', 'Medium'], ['Password12345!', 'Strong']])('"%s" shows %s', (pw, label) => {
    render(<PasswordStrength password={pw} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
