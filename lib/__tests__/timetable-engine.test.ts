import { parseTimeToMinutes, detectConflicts, ClassItem } from '../timetable-engine';

describe('parseTimeToMinutes', () => {
  it('parses 12-hour times', () => {
    expect(parseTimeToMinutes('9:30 AM')).toBe(9 * 60 + 30);
    expect(parseTimeToMinutes('1:15 PM')).toBe(13 * 60 + 15);
    expect(parseTimeToMinutes('12:00 AM')).toBe(0);
    expect(parseTimeToMinutes('12:45 PM')).toBe(12 * 60 + 45);
  });

  it('parses 24-hour times', () => {
    expect(parseTimeToMinutes('14:05')).toBe(14 * 60 + 5);
  });

  it('returns -1 for invalid input', () => {
    expect(parseTimeToMinutes('')).toBe(-1);
    expect(parseTimeToMinutes('noon')).toBe(-1);
    expect(parseTimeToMinutes('ab:cd')).toBe(-1);
  });
});

const cls = (id: string, title: string, startTime: string, endTime: string): ClassItem => ({
  id,
  title,
  time: `${startTime} - ${endTime}`,
  startTime,
  endTime,
  location: 'Room 1',
  color: '#000',
  type: 'lecture',
});

describe('detectConflicts', () => {
  it('flags overlapping classes both ways', () => {
    const result = detectConflicts([
      cls('a', 'Calculus', '9:00 AM', '11:00 AM'),
      cls('b', 'Physics', '10:00 AM', '12:00 PM'),
    ]);
    expect(result).toEqual({ a: 'Physics', b: 'Calculus' });
  });

  it('does not flag back-to-back classes', () => {
    const result = detectConflicts([
      cls('a', 'Calculus', '9:00 AM', '10:00 AM'),
      cls('b', 'Physics', '10:00 AM', '11:00 AM'),
    ]);
    expect(result).toEqual({});
  });

  it('ignores classes with unparseable times', () => {
    expect(
      detectConflicts([cls('a', 'A', 'TBA', 'TBA'), cls('b', 'B', '9:00 AM', '10:00 AM')])
    ).toEqual({});
  });
});
