import { supabase } from './supabase';
import { useQuery } from '@tanstack/react-query';
import { log } from '../lib/logger';

export interface Course {
  id: string;
  code: string;
  title: string;
  department?: string;
  instructor?: string;
  accent_color?: string;
  bg_color?: string;
  created_at?: string;
}

export const DYNAMIC_PALETTE = [
  { color: '#0a0a0a', bgColor: '#f4f4f5' }, // Grey 1
  { color: '#262626', bgColor: '#f4f4f5' }, // Grey 2
  { color: '#404040', bgColor: '#f4f4f5' }, // Grey 3
  { color: '#525252', bgColor: '#f4f4f5' }, // Grey 4
  { color: '#737373', bgColor: '#f4f4f5' }, // Grey 5
  { color: '#171717', bgColor: '#f4f4f5' }, // Grey 6
  { color: '#303030', bgColor: '#f4f4f5' }, // Grey 7
  { color: '#5c5c5c', bgColor: '#f4f4f5' }, // Grey 8
  { color: '#3a3a3a', bgColor: '#f4f4f5' }, // Grey 9
  { color: '#666666', bgColor: '#f4f4f5' }, // Grey 10
];

/**
 * Deterministically generates or returns color styling for any course code.
 * Guarantees consistent, accessible theme colors dynamically without hardcoding.
 */
export function getDynamicCourseColor(
  code?: string,
  customColor?: string,
  customBg?: string
): { color: string; bgColor: string } {
  if (customColor) {
    return {
      color: customColor,
      bgColor: customBg || `${customColor}15`,
    };
  }

  if (!code || code.trim().length === 0) {
    return DYNAMIC_PALETTE[0];
  }

  const cleaned = code.trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) {
    hash = cleaned.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % DYNAMIC_PALETTE.length;
  return DYNAMIC_PALETTE[index];
}

/**
 * Live fetch of all registered courses from Supabase.
 */
export async function fetchCoursesQuery(): Promise<Course[]> {
  const { data, error } = await supabase
    .from('courses')
    .select('*')
    .order('code', { ascending: true })
    .limit(2000);

  if (error) {
    log.error('Error fetching courses from database:', error);
    return [];
  }

  return (data || []).map((c: any) => {
    const fallbackColors = getDynamicCourseColor(c.code);
    return {
      id: c.id,
      code: c.code,
      title: c.title,
      department: c.department || undefined,
      instructor: c.instructor || 'Dept. Lecturer',
      accent_color: c.accent_color || fallbackColors.color,
      bg_color: c.bg_color || fallbackColors.bgColor,
      created_at: c.created_at,
    };
  });
}

/**
 * Inserts a new course dynamically into the Supabase database.
 */
export async function createCourseInDatabase(course: {
  code: string;
  title: string;
  department?: string;
  instructor?: string;
  accent_color?: string;
  bg_color?: string;
}): Promise<Course> {
  const colors = getDynamicCourseColor(course.code, course.accent_color, course.bg_color);

  const insertObj: any = {
    code: course.code.trim().toUpperCase(),
    title: course.title.trim(),
    instructor: course.instructor?.trim() || 'Dept. Lecturer',
    accent_color: colors.color,
    bg_color: colors.bgColor,
  };
  if (course.department) {
    insertObj.department = course.department.trim();
  }

  const { data, error } = await supabase
    .from('courses')
    .insert(insertObj)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'Failed to create course');
  }

  return data as Course;
}

/**
 * React Hook for any component to dynamically access courses from Supabase.
 */
export function useCourses() {
  return useQuery({
    queryKey: ['courses'],
    queryFn: fetchCoursesQuery,
    staleTime: 1000 * 60 * 5, // 5 minutes cache
  });
}
