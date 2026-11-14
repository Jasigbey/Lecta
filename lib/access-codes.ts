import { supabase } from './supabase';

export interface CohortInfo {
  code: string;
  department: string;
  programmeName: string;
  yearLevel: string;
  institution?: string;
  roleGranted?: 'student' | 'rep';
}

/**
 * Universal catalog of standard academic faculties and programmes of study.
 * Covers Science, Engineering, Law, Medicine, Humanities, Management, and Arts.
 */
export const UNIVERSAL_PROGRAMMES = [
  { faculty: 'Faculty of Law', programme: 'LL.B. Law', defaultLevel: 'Level 300', code: 'LAW-300' },
  { faculty: 'College of Medicine', programme: 'MBBS Medicine & Surgery', defaultLevel: 'Level 400', code: 'MED-400' },
  { faculty: 'Faculty of Engineering', programme: 'B.Eng. Mechanical Engineering', defaultLevel: 'Level 200', code: 'ENG-200' },
  { faculty: 'Faculty of Engineering', programme: 'B.Eng. Electrical & Electronics Engineering', defaultLevel: 'Level 400', code: 'ENG-400' },
  { faculty: 'Faculty of Engineering', programme: 'B.Eng. Civil Engineering', defaultLevel: 'Level 300', code: 'ENG-300' },
  { faculty: 'Faculty of Computing', programme: 'B.Sc. Computer Science', defaultLevel: 'Level 300', code: 'CS-300' },
  { faculty: 'Faculty of Computing', programme: 'B.Sc. Software Engineering', defaultLevel: 'Level 200', code: 'SE-200' },
  { faculty: 'Faculty of Computing', programme: 'B.Sc. Cybersecurity & IT', defaultLevel: 'Level 200', code: 'CYBER-200' },
  { faculty: 'Faculty of Nursing Science', programme: 'B.N.Sc. Nursing Science', defaultLevel: 'Level 200', code: 'NUR-200' },
  { faculty: 'Faculty of Pharmacy', programme: 'Pharm.D. Pharmacy', defaultLevel: 'Level 300', code: 'PHARM-300' },
  { faculty: 'Faculty of Management', programme: 'B.Sc. Accounting', defaultLevel: 'Level 200', code: 'ACC-200' },
  { faculty: 'Faculty of Management', programme: 'B.Sc. Business Administration', defaultLevel: 'Level 300', code: 'BUS-300' },
  { faculty: 'Faculty of Social Sciences', programme: 'B.Sc. Economics', defaultLevel: 'Level 300', code: 'ECON-300' },
  { faculty: 'Faculty of Arts', programme: 'B.A. Mass Communication', defaultLevel: 'Level 200', code: 'MASS-200' },
  { faculty: 'Faculty of Environmental Design', programme: 'B.Sc. Architecture', defaultLevel: 'Level 300', code: 'ARCH-300' },
];

/**
 * Built-in fallback access codes directory.
 * Guarantees zero downtime validation across every academic programme even if network is offline.
 */
export const FALLBACK_ACCESS_CODES: Record<string, CohortInfo> = {
  'LAW-100': { code: 'LAW-100', department: 'Faculty of Law', programmeName: 'LL.B. Law', yearLevel: 'Level 100', roleGranted: 'student' },
  'LAW-200': { code: 'LAW-200', department: 'Faculty of Law', programmeName: 'LL.B. Law', yearLevel: 'Level 200', roleGranted: 'student' },
  'LAW-300': { code: 'LAW-300', department: 'Faculty of Law', programmeName: 'LL.B. Law', yearLevel: 'Level 300', roleGranted: 'student' },
  'LAW-400': { code: 'LAW-400', department: 'Faculty of Law', programmeName: 'LL.B. Law', yearLevel: 'Level 400', roleGranted: 'student' },
  'MED-100': { code: 'MED-100', department: 'College of Medicine', programmeName: 'MBBS Medicine & Surgery', yearLevel: 'Level 100', roleGranted: 'student' },
  'MED-400': { code: 'MED-400', department: 'College of Medicine', programmeName: 'MBBS Medicine & Surgery', yearLevel: 'Level 400', roleGranted: 'student' },
  'ENG-100': { code: 'ENG-100', department: 'Faculty of Engineering', programmeName: 'B.Eng. General Engineering', yearLevel: 'Level 100', roleGranted: 'student' },
  'ENG-200': { code: 'ENG-200', department: 'Faculty of Engineering', programmeName: 'B.Eng. Mechanical Engineering', yearLevel: 'Level 200', roleGranted: 'student' },
  'ENG-300': { code: 'ENG-300', department: 'Faculty of Engineering', programmeName: 'B.Eng. Civil Engineering', yearLevel: 'Level 300', roleGranted: 'student' },
  'ENG-400': { code: 'ENG-400', department: 'Faculty of Engineering', programmeName: 'B.Eng. Electrical Engineering', yearLevel: 'Level 400', roleGranted: 'student' },
  'CS-100': { code: 'CS-100', department: 'Faculty of Computing', programmeName: 'B.Sc. Computer Science', yearLevel: 'Level 100', roleGranted: 'student' },
  'CS-200': { code: 'CS-200', department: 'Faculty of Computing', programmeName: 'B.Sc. Computer Science', yearLevel: 'Level 200', roleGranted: 'student' },
  'CS-300': { code: 'CS-300', department: 'Faculty of Computing', programmeName: 'B.Sc. Computer Science', yearLevel: 'Level 300', roleGranted: 'student' },
  'CS-400': { code: 'CS-400', department: 'Faculty of Computing', programmeName: 'B.Sc. Computer Science', yearLevel: 'Level 400', roleGranted: 'student' },
  'NUR-200': { code: 'NUR-200', department: 'Faculty of Nursing Science', programmeName: 'B.N.Sc. Nursing Science', yearLevel: 'Level 200', roleGranted: 'student' },
  'PHARM-300': { code: 'PHARM-300', department: 'Faculty of Pharmacy', programmeName: 'Pharm.D. Pharmacy', yearLevel: 'Level 300', roleGranted: 'student' },
  'ACC-200': { code: 'ACC-200', department: 'Faculty of Management', programmeName: 'B.Sc. Accounting', yearLevel: 'Level 200', roleGranted: 'student' },
  'BUS-300': { code: 'BUS-300', department: 'Faculty of Management', programmeName: 'B.Sc. Business Administration', yearLevel: 'Level 300', roleGranted: 'student' },
  'MASS-200': { code: 'MASS-200', department: 'Faculty of Arts', programmeName: 'B.A. Mass Communication', yearLevel: 'Level 200', roleGranted: 'student' },
  'ECON-300': { code: 'ECON-300', department: 'Faculty of Social Sciences', programmeName: 'B.Sc. Economics', yearLevel: 'Level 300', roleGranted: 'student' },
  'LECTA-2026': { code: 'LECTA-2026', department: 'All Programmes', programmeName: 'Universal Student Classroom', yearLevel: 'Level 100 - 500', roleGranted: 'student' },
  'ADMIN-REP-2026': { code: 'ADMIN-REP-2026', department: 'Faculty Administration', programmeName: 'Course Representative Hub', yearLevel: 'All Levels', roleGranted: 'rep' },
};

/**
 * Normalizes user-entered code string (trims, strips accidental spaces, converts to uppercase).
 */
export function normalizeAccessCode(input: string): string {
  return (input || '').trim().toUpperCase().replace(/\s+/g, '-');
}

/**
 * Validates an access code entered by a student or course rep.
 * Checks the Supabase database table first, falling back to local registry.
 */
export async function validateCohortAccessCode(inputCode: string): Promise<{
  valid: boolean;
  cohort?: CohortInfo;
  error?: string;
}> {
  const normalized = normalizeAccessCode(inputCode);
  if (!normalized || normalized.length < 3) {
    return { valid: false, error: 'Please enter a valid access code (e.g. LAW-300, ENG-200).' };
  }

  try {
    const { data, error } = await supabase
      .from('cohort_access_codes')
      .select('*')
      .eq('code', normalized)
      .eq('is_active', true)
      .maybeSingle();

    if (!error && data) {
      return {
        valid: true,
        cohort: {
          code: data.code,
          department: data.department,
          programmeName: data.programme_name || data.department,
          yearLevel: data.year_level,
          institution: data.institution_id || 'Universal Campus',
          roleGranted: (data.role_granted as 'student' | 'rep') || 'student',
        },
      };
    }
  } catch (err) {
    // Database query failed (e.g. offline / schema migration pending), gracefully proceed to fallback
    console.warn('Database access code query fallback:', err);
  }

  // Check fallback registry
  const fallback = FALLBACK_ACCESS_CODES[normalized];
  if (fallback) {
    return {
      valid: true,
      cohort: fallback,
    };
  }

  // Dynamic pattern detection (e.g. "LAW300", "CS200", "NUR400")
  const stripped = normalized.replace(/[^A-Z0-9]/g, '');
  for (const [key, val] of Object.entries(FALLBACK_ACCESS_CODES)) {
    if (key.replace(/[^A-Z0-9]/g, '') === stripped) {
      return { valid: true, cohort: val };
    }
  }

  return {
    valid: false,
    error: 'Invalid or expired code. Ask your Course Rep or Department Administrator for your class code.',
  };
}

/**
 * Applies a validated cohort access code to the user's profile.
 * - Attempts database RPC `apply_cohort_access_code` first if installed.
 * - Falls back to direct update of standard profile columns (`department`, `year_level`).
 * - Explicitly avoids self-elevating `role` or `is_verified` client-side to satisfy
 *   PostgreSQL `trg_protect_profile_roles` security constraints.
 */
export async function applyCohortAccessCode(
  userId: string,
  cohort: CohortInfo
): Promise<{ success: boolean; error?: string }> {
  try {
    // 1. Try server-side RPC first (executes under SECURITY DEFINER in database)
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('apply_cohort_access_code', {
        p_code: cohort.code,
      });

      if (!rpcError && rpcData?.success) {
        await supabase.auth.updateUser({
          data: {
            department: rpcData.department || cohort.programmeName || cohort.department,
            year_level: rpcData.year_level || cohort.yearLevel,
            cohort_code: cohort.code,
            class_joined: true,
          },
        });
        return { success: true };
      }
    } catch {
      // RPC not yet deployed to Supabase instance; proceed with safe client-side fallback
    }

    // 2. Direct client-side update:
    // IMPORTANT: Only update allowed student fields (department, year_level).
    // Do NOT include 'is_verified' or 'role' here directly from client SDK,
    // as Supabase trigger 'trg_protect_profile_roles' blocks client role elevation.
    const updatePayload: { department: string; year_level: string } = {
      department: cohort.programmeName || cohort.department,
      year_level: cohort.yearLevel,
    };

    const { error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId);

    if (error) {
      console.error('Error applying cohort to profile:', error);
      return { success: false, error: error.message };
    }

    // 3. Keep Auth metadata fresh so current session is aware of cohort
    await supabase.auth.updateUser({
      data: {
        department: updatePayload.department,
        year_level: updatePayload.year_level,
        cohort_code: cohort.code,
        class_joined: true,
      },
    });

    return { success: true };
  } catch (err: any) {
    console.error('Unexpected error applying cohort access code:', err);
    return { success: false, error: err?.message || 'Failed to update profile.' };
  }
}
