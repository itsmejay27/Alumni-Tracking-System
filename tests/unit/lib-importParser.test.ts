import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseTracerTable, toBirthDate, detectProgram, yearFromFileName, editDistance } from '@/lib/importParser';

afterEach(() => vi.useRealTimers());

describe('toBirthDate (birthdays typed in many ways)', () => {
  it.each([
    ['2001-04-20', '2001-04-20'],
    ['04/20/2001', '2001-04-20'],
    ['4-5-2001', '2001-04-05'],
    ['April 20,2001', '2001-04-20'],
    ['Aoril 20 2001', '2001-04-20'],
    ['Febuary 3, 1999', '1999-02-03'],
    ['20 March 2000', '2000-03-20'],
    ['36999', '2001-04-18'],
    ['01/01/1900', ''],
    ['02/30/2001', ''],
    ['13/01/2001', ''],
    ['not a date', ''],
    ['', ''],
  ])('"%s" -> "%s"', (input, out) => expect(toBirthDate(input)).toBe(out));

  it('rejects birthdays of people younger than 14', () => {
    expect(toBirthDate(`01/01/${new Date().getFullYear() - 5}`)).toBe('');
  });
});

describe('detectProgram', () => {
  it.each([
    ['Bachelor of Science in Information Technology', 'BSIT'],
    ['BSIT 4A', 'BSIT'],
    ['Bachelor of Elementary Education', 'BEED'],
    ['BSBA Major in Financial Management', 'BSBA-FM'],
    ['BSBA_OM', 'BSBA-OM'],
    ['BS Office Administration', 'BSOA'],
    ['Bachelor of Secondary Education', null],
  ])('%s -> %s', (input, out) => expect(detectProgram(input)).toBe(out));
});

describe('helpers', () => {
  it('yearFromFileName takes the last year', () => {
    expect(yearFromFileName('BSIT_2024-2025.xlsx')).toBe(2025);
    expect(yearFromFileName('graduates.xlsx')).toBe(0);
  });
  it('editDistance', () => {
    expect(editDistance('april', 'aoril')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
  });
});

describe('parseTracerTable - simple table / Google Forms export', () => {
  const table = [
    ['Last Name', 'First Name', 'Middle Name', 'Email', 'Program', 'Year Graduated', 'Sex', 'Birthdate', 'Mobile', 'Employment Status', 'Position', 'Company'],
    ['dela cruz', 'juan', 'santos', 'Juan@Mail.com', 'BSIT', '2023-2024', 'M', '04/20/2001', '9171234567', 'Employed', 'Developer', 'Acme'],
    ['reyes', 'ana', '', 'none', 'BEED', '2024', 'Female', 'May 1 2000', '639181112222', 'Self-employed', 'Owner', 'Sari-sari'],
    ['lim', 'ben', '', '', '', '', '', '', '', 'unemployed', '', 'NONE'],
    ['', '', '', '', '', '', '', '', '', '', '', ''],
    ['ong', 'joy', '', '', 'Bachelor of Secondary Education', '', '', '', '', '', '', ''],
  ];
  const res = parseTracerTable(table, { defaultYear: 2022, fileName: 'export.csv' });

  it('reads every graduate row and skips blank rows', () => {
    expect(res.format).toBe('table');
    expect(res.rows).toHaveLength(4);
  });
  it('upper-cases names and lower-cases emails, dropping invalid ones', () => {
    expect(res.rows[0]).toMatchObject({ lastName: 'DELA CRUZ', givenName: 'JUAN', middleName: 'SANTOS', email: 'juan@mail.com' });
    expect(res.rows[1].email).toBeNull();
  });
  it('restores the 0 that Excel drops from mobile numbers', () => {
    expect(res.rows[0].mobileNo).toBe('09171234567');
    expect(res.rows[1].mobileNo).toBe('09181112222');
  });
  it('maps status, sex, year and birthday', () => {
    expect(res.rows.map((r) => r.status)).toEqual(['Employed', 'Self-Employed', 'Unemployed', 'Not Tracked']);
    expect(res.rows[0]).toMatchObject({ sex: 'Male', yearGraduated: 2024, dateOfBirth: '2001-04-20' });
    expect(res.rows[1]).toMatchObject({ sex: 'Female', yearGraduated: 2024, dateOfBirth: '2000-05-01' });
    expect(res.rows[2].yearGraduated).toBe(2022); // default year
  });
  it('treats "NONE" as no company', () => expect(res.rows[2].company).toBe(''));
  it('carries the program down merged cells, and never guesses for programs not traced (BSED)', () => {
    expect(res.rows.map((r) => r.course)).toEqual(['BSIT', 'BEED', 'BEED', null]);
    expect(res.unknownProgram).toBe(1);
    expect(res.programsFound.sort()).toEqual(['BEED', 'BSIT']);
  });
});

describe('parseTracerTable - official OMSU tracer sheet', () => {
  const sheet = [
    ['OCCIDENTAL MINDORO STATE UNIVERSITY'],
    ['GRADUATE TRACER'],
    ['No.', 'Name of Graduate', 'Present Address', 'Contact Number', 'Employment Status', 'Name of Company', 'Company Address', "Father's Name", 'Contact Number'],
    ['', 'MALE'],
    ['1', 'ANDAYA, JAMMEL NUÑEZ', 'Mamburao', '09170000001', 'Employed', 'LGU Mamburao', 'Poblacion', 'Pedro Andaya', '9170000002'],
    ['2', 'BALARES, JOHN', 'Payompon', '', 'Unemployed', '', '', '', ''],
    ['', 'FEMALE'],
    ['3', 'CRUZ, MARIA CLARA REYES', 'Tayamaan', '09170000003', '', '', '', '', ''],
    ['', 'TOTAL 3'],
    ['', 'Prepared by: Program Chair'],
  ];
  const res = parseTracerTable(sheet, { defaultYear: 2020, fileName: 'BSIT_2019-2020.xlsx' });

  it('finds the header below the letterhead and recognises the format', () => {
    expect(res.format).toBe('tracer-sheet');
    expect(res.rows).toHaveLength(3);
  });
  it('splits "SURNAME, GIVEN MIDDLE" names', () => {
    expect(res.rows[0]).toMatchObject({ lastName: 'ANDAYA', givenName: 'JAMMEL', middleName: 'NUÑEZ' });
    expect(res.rows[1]).toMatchObject({ lastName: 'BALARES', givenName: 'JOHN', middleName: '' });
    expect(res.rows[2]).toMatchObject({ lastName: 'CRUZ', givenName: 'MARIA CLARA', middleName: 'REYES' });
  });
  it('uses MALE / FEMALE section rows for sex', () => {
    expect(res.rows.map((r) => r.sex)).toEqual(['Male', 'Male', 'Female']);
  });
  it('takes the program and year from the file name', () => {
    expect(res.rows.every((r) => r.course === 'BSIT' && r.yearGraduated === 2020)).toBe(true);
  });
  it('reads employer address and parent contact into the right fields', () => {
    expect(res.rows[0]).toMatchObject({ employerAddress: 'Poblacion', company: 'LGU Mamburao', fatherName: 'PEDRO ANDAYA', fatherContact: '09170000002', presentAddress: 'Mamburao' });
  });
  it('skips totals and signature lines', () => expect(res.rows.find((r) => /TOTAL|PREPARED/.test(r.lastName))).toBeUndefined());
});
