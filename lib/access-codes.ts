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
 * Normalizes user-entered code string (trims, strips accidental spaces, converts to uppercase).
 */
export function normalizeAccessCode(input: string): string {
  return (input || '').trim().toUpperCase().replace(/\s+/g, '-');
}

/**
 * Validates an access code via the server-side RPC `validate_cohort_access_code`.
 * The code list is never readable from the client, so codes cannot be enumerated or
 * bundled into the app; attempts are rate limited in the database.
 */
export async function validateCohortAccessCode(inputCode: string): Promise<{
  valid: boolean;
  cohort?: CohortInfo;
  error?: string;
}> {
  const normalized = normalizeAccessCode(inputCode);
  if (!normalized || normalized.length < 3 || normalized.length > 40) {
    return { valid: false, error: 'Please enter a valid access code (e.g. LAW-300, ENG-200).' };
  }

  try {
    const { data, error } = await supabase.rpc('validate_cohort_access_code', { p_code: normalized });
    if (error) {
      return { valid: false, error: 'Could not verify the code right now. Please try again.' };
    }
    if (data?.success) {
      return {
        valid: true,
        cohort: {
          code: normalized,
          department: data.department,
          programmeName: data.programme_name || data.department,
          yearLevel: data.year_level,
          institution: data.institution_id || undefined,
          roleGranted: 'student',
        },
      };
    }
    return {
      valid: false,
      error: data?.error || 'Invalid or expired code. Ask your Course Rep or Department Administrator for your class code.',
    };
  } catch {
    return { valid: false, error: 'Could not verify the code right now. Please try again.' };
  }
}

/**
 * Applies a cohort access code to the signed-in user's profile.
 * Everything is enforced server-side by `apply_cohort_access_code` (SECURITY DEFINER):
 * the client never writes role / is_verified and there is no client-side fallback.
 */
export async function applyCohortAccessCode(
  _userId: string,
  cohort: CohortInfo
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('apply_cohort_access_code', { p_code: cohort.code });
    if (error) return { success: false, error: 'Could not join the class. Please try again.' };
    if (!data?.success) return { success: false, error: data?.error || 'Invalid or expired code.' };

    await supabase.auth.updateUser({
      data: {
        department: data.department,
        year_level: data.year_level,
        cohort_code: cohort.code,
        class_joined: true,
      },
    });
    return { success: true };
  } catch {
    return { success: false, error: 'Could not join the class. Please try again.' };
  }
}
