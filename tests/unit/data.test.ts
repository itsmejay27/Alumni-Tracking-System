import { describe, it, expect } from 'vitest';
import { mockRecords } from '@/app/components/csvRecords';

describe('alumni data integrity', () => {
  it('has records', () => expect(mockRecords.length).toBeGreaterThan(100));
  it('ids are unique', () => expect(new Set(mockRecords.map(r => r.id)).size).toBe(mockRecords.length));
  it('student IDs are unique', () => expect(new Set(mockRecords.map(r => r.studentId)).size).toBe(mockRecords.length));
  it('emails are institutional', () => mockRecords.forEach(r => expect(r.email).toMatch(/@omsc\.edu\.ph$/)));
  it('mobile numbers are 11-digit PH format', () => mockRecords.forEach(r => expect(r.mobileNo).toMatch(/^09\d{9}$/)));
  it('dates of birth are valid ISO dates', () => mockRecords.forEach(r => expect(isNaN(Date.parse(r.dateOfBirth))).toBe(false)));
  it('enums contain only allowed values', () => mockRecords.forEach(r => {
    expect(['BSIT', 'BEED', 'BSBA-FM', 'BSBA-OM', 'BSOA']).toContain(r.course);
    expect(['Employed', 'Self-Employed', 'Unemployed']).toContain(r.status);
    expect(['Male', 'Female']).toContain(r.sex);
  }));
  it('employed alumni have a company and position', () => mockRecords
    .filter(r => r.status !== 'Unemployed')
    .forEach(r => { expect(r.currentCompany).toBeTruthy(); expect(r.currentPosition).toBeTruthy(); }));
});
