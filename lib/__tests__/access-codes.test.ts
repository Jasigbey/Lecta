const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockUpdateUser = jest.fn().mockResolvedValue({});

jest.mock('../supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
    auth: { updateUser: (...args: unknown[]) => mockUpdateUser(...args) },
  },
}));

import {
  normalizeAccessCode,
  validateCohortAccessCode,
  applyCohortAccessCode,
} from '../access-codes';

beforeEach(() => {
  mockRpc.mockReset();
  mockFrom.mockReset();
  mockUpdateUser.mockClear();
});

describe('normalizeAccessCode', () => {
  it('trims, uppercases and dashes whitespace', () => {
    expect(normalizeAccessCode('  cs l300 ab12 ')).toBe('CS-L300-AB12');
    expect(normalizeAccessCode('')).toBe('');
  });
});

describe('validateCohortAccessCode', () => {
  it('rejects too-short or too-long codes without calling the server', async () => {
    expect((await validateCohortAccessCode('ab')).valid).toBe(false);
    expect((await validateCohortAccessCode('A'.repeat(50))).valid).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('validates through the server RPC only (never reads the codes table)', async () => {
    mockRpc.mockResolvedValue({
      data: {
        success: true,
        department: 'Faculty X',
        programme_name: 'BSc Y',
        year_level: 'Level 300',
      },
      error: null,
    });
    const res = await validateCohortAccessCode('cs-l300-abc123');
    expect(mockRpc).toHaveBeenCalledWith('validate_cohort_access_code', {
      p_code: 'CS-L300-ABC123',
    });
    expect(mockFrom).not.toHaveBeenCalled();
    expect(res.valid).toBe(true);
    expect(res.cohort).toMatchObject({
      programmeName: 'BSc Y',
      yearLevel: 'Level 300',
      roleGranted: 'student',
    });
  });

  it('never grants a role from the client, whatever the server returns', async () => {
    mockRpc.mockResolvedValue({
      data: {
        success: true,
        department: 'D',
        programme_name: 'P',
        year_level: 'Level 100',
        role_granted: 'rep',
      },
      error: null,
    });
    const res = await validateCohortAccessCode('CODE-123');
    expect(res.cohort?.roleGranted).toBe('student');
  });

  it('returns the server error for an invalid code', async () => {
    mockRpc.mockResolvedValue({
      data: { success: false, error: 'Invalid or expired code.' },
      error: null,
    });
    const res = await validateCohortAccessCode('WRONG-1');
    expect(res).toEqual({ valid: false, error: 'Invalid or expired code.' });
  });

  it('fails closed when the RPC errors', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect((await validateCohortAccessCode('ANY-CODE')).valid).toBe(false);
  });
});

describe('applyCohortAccessCode', () => {
  const cohort = {
    code: 'CS-L300-ABC123',
    department: 'D',
    programmeName: 'P',
    yearLevel: 'Level 300',
  };

  it('uses the RPC and does not fall back to a client-side profile update', async () => {
    mockRpc.mockResolvedValue({
      data: { success: false, error: 'Invalid or expired code.' },
      error: null,
    });
    const res = await applyCohortAccessCode('user-1', cohort);
    expect(res.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fails (no fallback) when the RPC errors', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'not deployed' } });
    const res = await applyCohortAccessCode('user-1', cohort);
    expect(res.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('syncs auth metadata on success without touching role', async () => {
    mockRpc.mockResolvedValue({
      data: { success: true, department: 'P', year_level: 'Level 300' },
      error: null,
    });
    const res = await applyCohortAccessCode('user-1', cohort);
    expect(res.success).toBe(true);
    const payload = mockUpdateUser.mock.calls[0][0];
    expect(payload.data).toMatchObject({
      department: 'P',
      year_level: 'Level 300',
      class_joined: true,
    });
    expect(payload.data.role).toBeUndefined();
  });
});
