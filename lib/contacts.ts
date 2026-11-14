import { supabase } from './supabase';

export interface ContactItem {
  id: string;
  name: string;
  role: string;
  rawRole: string;
  dept: string;
  yearLevel?: string | null;
  idNum: string;
  initials: string;
  bgColor: string;
  textColor: string;
  isVerified: boolean;
  avatar_url?: string | null;
}

const CONTACT_COLORS = [
  { bg: '#dbeafe', text: '#1d4ed8' },
  { bg: '#e0e7ff', text: '#4338ca' },
  { bg: '#dcfce7', text: '#15803d' },
  { bg: '#ffedd5', text: '#c2410c' },
  { bg: '#f3e8ff', text: '#6b21a8' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || 'U').substring(0, 2).toUpperCase();
}

export async function searchContacts(params: {
  currentUserId: string;
  query?: string;
  roleFilter?: string;
  departmentFilter?: string | null;
  limit?: number;
}): Promise<ContactItem[]> {
  const {
    currentUserId,
    query = '',
    roleFilter = 'All',
    departmentFilter,
    limit = 40,
  } = params;

  let req = supabase
    .from('profiles')
    .select('id, full_name, email, role, department, year_level, student_id, avatar_url')
    .neq('id', currentUserId)
    .order('full_name', { ascending: true })
    .limit(limit);

  if (roleFilter === 'Student') req = req.eq('role', 'student');
  else if (roleFilter === 'Rep') req = req.eq('role', 'rep');
  else if (roleFilter === 'Lecturer') req = req.eq('role', 'lecturer');

  if (departmentFilter) {
    req = req.eq('department', departmentFilter);
  }

  const trimmed = query.trim();
  if (trimmed.length > 0) {
    const safe = trimmed.replace(/[%_(),]/g, '');
    if (safe.length > 0) {
      req = req.or(`full_name.ilike.%${safe}%,department.ilike.%${safe}%,student_id.ilike.%${safe}%`);
    }
  }

  const { data, error } = await req;
  if (error) throw error;

  return (data || []).map((p: any, idx: number) => {
    const displayName = p.full_name || p.email || 'User';
    const palette = CONTACT_COLORS[idx % CONTACT_COLORS.length];
    return {
      id: p.id,
      name: displayName,
      role: p.role === 'rep' ? 'Course Rep' : p.role === 'lecturer' ? 'Lecturer' : 'Student',
      rawRole: p.role || 'student',
      dept: p.department || 'General',
      yearLevel: p.year_level || null,
      idNum: p.student_id || 'N/A',
      initials: getInitials(displayName),
      bgColor: palette.bg,
      textColor: palette.text,
      isVerified: p.role === 'rep' || p.role === 'lecturer',
      avatar_url: p.avatar_url || null,
    };
  });
}
