import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('@/lib/supabase', async () => (await import('../mocks/supabase')).mockModule());
import { db, resetDb } from '../mocks/supabase';
import {
  ageFrom, currentJob, isEmployed, isTracked, rowToRecord, courseScopeForRole, missingProfileFields, surnameFirst,
  saveMyRecord, patchRecord, fetchMyRecord, type AlumniRecord,
} from '@/lib/alumni';

beforeEach(() => resetDb());
afterEach(() => vi.useRealTimers());

const base = (over: Partial<AlumniRecord> = {}): AlumniRecord => ({
  id: 'r1', lastName: 'CRUZ', givenName: 'JUAN', middleName: 'S', name: 'JUAN CRUZ', email: 'juan@mail.com', batch: '2023-2024',
  yearGraduated: 2024, sex: 'Male', dateOfBirth: '2000-01-01', civilStatus: 'Single', mobileNo: '09171234567', facebookName: '',
  presentAddress: 'Mamburao', permanentAddress: 'Mamburao', course: 'BSIT', status: 'Unemployed', lastUpdated: '',
  fatherName: 'PEDRO', fatherContact: '09170000001', motherName: 'MARIA', motherContact: '09170000002', ...over,
});

describe('ageFrom', () => {
  it('counts birthdays correctly', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 2));
    expect(ageFrom('2000-12-02')).toBe(26);
    expect(ageFrom('2000-12-03')).toBe(25);
    expect(ageFrom('')).toBeNull();
    expect(ageFrom('nonsense')).toBeNull();
  });
});

describe('employment helpers', () => {
  it('isEmployed / isTracked', () => {
    expect(isEmployed(base({ status: 'Self-Employed' }))).toBe(true);
    expect(isEmployed(base({ status: 'Unemployed' }))).toBe(false);
    expect(isTracked(base({ status: 'Not Tracked' }))).toBe(false);
    expect(isTracked(base({ status: 'Unemployed' }))).toBe(true);
  });

  it('currentJob prefers the permanent job when there are two current jobs', () => {
    const job = (id: string, s: string, endDate: string | null = null) => ({ id, position: id, company: 'C', employerType: 'Private', employmentStatus: s, endDate, recordedAt: '' });
    const r = base({ status: 'Employed', employmentHistory: [job('old', 'Permanent', '2024-01'), job('perm', 'Permanent'), job('side', 'Contractual')] });
    expect(currentJob(r)!.id).toBe('perm');
    expect(currentJob(base({ status: 'Employed', employmentHistory: [job('a', 'Contractual'), job('b', 'Job Order')] }))!.id).toBe('b');
  });

  it('currentJob turns older single-job records into a job entry', () => {
    const j = currentJob(base({ status: 'Employed', currentPosition: 'Clerk', currentCompany: 'LGU', employmentStatus: 'DAILY WAGE', employerType: 'Government' }))!;
    expect(j).toMatchObject({ id: 'legacy', position: 'Clerk', employmentStatus: 'Job Order', jobLevel: 'Job Order', employerType: 'Government' });
    expect(currentJob(base({ status: 'Unemployed' }))).toBeNull();
  });
});

describe('records from the database', () => {
  it('rowToRecord fills defaults and keeps unknown values unknown', () => {
    const r = rowToRecord({ id: 'x', user_id: null, email: null, course: 'BEED', batch: '2019-2020', data: { givenName: 'ANA', lastName: 'REYES', email: 'ana@mail.com' } });
    expect(r).toMatchObject({ name: 'ANA REYES', email: 'ana@mail.com', course: 'BEED', yearGraduated: 2020, sex: '', civilStatus: '', accountLinked: false });
    expect(rowToRecord({ id: 'y', user_id: 'u1', email: 'z@mail.com', course: 'BSIT', batch: '2020-2021', data: {} }).accountLinked).toBe(true);
  });

  it('courseScopeForRole', () => {
    expect(courseScopeForRole('admin.bsit')).toBe('BSIT');
    expect(courseScopeForRole('admin.bsba-om')).toBe('BSBA-OM');
    expect(courseScopeForRole('admin')).toBeNull();
    expect(courseScopeForRole('superadmin')).toBeNull();
  });

  it('surnameFirst', () => {
    expect(surnameFirst({ lastName: 'CRUZ', givenName: 'JUAN', middleName: 'SANTOS' })).toBe('CRUZ, JUAN SANTOS');
    expect(surnameFirst({ lastName: 'CRUZ', givenName: 'JUAN', middleName: ' ' })).toBe('CRUZ, JUAN');
  });

  it('fetchMyRecord returns the alumnus record or null', async () => {
    db.tables.alumni_records = { data: { id: 'a', user_id: 'u', email: 'e@x.com', course: 'BSIT', batch: '2023-2024', data: { givenName: 'E' } } };
    expect((await fetchMyRecord('u'))!.givenName).toBe('E');
    db.tables.alumni_records = { data: null };
    expect(await fetchMyRecord('u')).toBeNull();
  });
});

describe('missingProfileFields (what an alumnus must still fill in)', () => {
  it('a complete unemployed profile has nothing missing', () => expect(missingProfileFields(base())).toEqual([]));
  it('no record at all', () => expect(missingProfileFields(null)).toEqual(['Your alumni profile']));
  it('mobile number must be 11 digits starting with 09', () => {
    expect(missingProfileFields(base({ mobileNo: '9171234567' }))).toContain('Mobile number');
    expect(missingProfileFields(base({ mobileNo: '08171234567' }))).toContain('Mobile number');
  });
  it('parents need names and valid numbers', () => {
    expect(missingProfileFields(base({ fatherContact: '123' }))).toContain("Father's name and contact number");
    expect(missingProfileFields(base({ motherName: '' }))).toContain("Mother's name and contact number");
  });
  it('sex, birthday, civil status, addresses, year', () => {
    const m = missingProfileFields(base({ sex: '', dateOfBirth: '', civilStatus: '', presentAddress: ' ', permanentAddress: '', yearGraduated: 0 }));
    expect(m).toEqual(expect.arrayContaining(['Sex', 'Date of birth', 'Civil status', 'Present address', 'Permanent address', 'Year graduated']));
  });
  it('employment status must be answered', () => expect(missingProfileFields(base({ status: 'Not Tracked' }))).toContain('Employment status'));
  it('employed graduates need a current job and a proof of employment', () => {
    expect(missingProfileFields(base({ status: 'Employed' }))).toContain('Current job');
    const job = { id: 'j', position: 'Dev', company: 'C', employerType: 'Private', employmentStatus: 'Permanent', recordedAt: '' };
    expect(missingProfileFields(base({ status: 'Employed', employmentHistory: [job] }))).toContain('Proof of employment');
    expect(missingProfileFields(base({ status: 'Employed', employmentHistory: [{ ...job, proofPath: 'u/p.pdf' }] }))).toEqual([]);
  });
});

describe('saving records', () => {
  it('saveMyRecord updates an existing record with a lower-case email and no id/account flag in data', async () => {
    const { id, name, ...rest } = base({ email: 'JUAN@Mail.com', accountLinked: true });
    await saveMyRecord('user-1', { ...rest, id });
    const w = db.writes[0];
    expect(w).toMatchObject({ table: 'alumni_records', op: 'update' });
    expect(w.payload).toMatchObject({ user_id: 'user-1', email: 'juan@mail.com', course: 'BSIT', batch: '2023-2024' });
    expect(w.payload.data.id).toBeUndefined();
    expect(w.payload.data.accountLinked).toBeUndefined();
    expect(w.filters).toContainEqual(['eq', 'id', 'r1']);
  });

  it('saveMyRecord inserts a new record and returns its id', async () => {
    db.tables['alumni_records:insert'] = { data: { id: 'new-id' } };
    const { id, name, ...rest } = base();
    expect(await saveMyRecord('user-1', rest)).toBe('new-id');
  });

  it('saveMyRecord throws when the database refuses', async () => {
    db.tables['alumni_records:update'] = { error: { message: 'permission denied' } };
    const { name, ...rest } = base();
    await expect(saveMyRecord('user-1', rest)).rejects.toMatchObject({ message: 'permission denied' });
  });

  it('patchRecord changes only the given fields and removes undefined ones', async () => {
    db.tables['alumni_records'] = { data: { data: { givenName: 'JUAN', archived: true, status: 'Employed' } } };
    db.tables['alumni_records:update'] = { data: [{ id: 'r1' }] };
    expect(await patchRecord('r1', { archived: undefined, status: 'Unemployed' })).toEqual({ ok: true });
    expect(db.writes[0].payload.data).toEqual({ givenName: 'JUAN', status: 'Unemployed' });
  });

  it('patchRecord reports records the user may not change', async () => {
    db.tables['alumni_records'] = { data: null };
    expect(await patchRecord('r1', { status: 'Employed' })).toEqual({ ok: false, error: "You can't change this record." });
    db.tables['alumni_records'] = { data: { data: {} } };
    db.tables['alumni_records:update'] = { data: [] };
    expect((await patchRecord('r1', { status: 'Employed' })).ok).toBe(false);
  });
});
