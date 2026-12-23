import { safeStorage } from './storage';
import { safeJsonParse } from '../lib/safe-json';

export type NewsCategory = 'All' | 'Campus' | 'Tech' | 'Academic' | 'Career' | 'Events';

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: Exclude<NewsCategory, 'All'>;
  source: string;
  author: string;
  publishedAt: string;
  readTime: string;
  imageUrl?: string;
  isFeatured?: boolean;
  isBreaking?: boolean;
}

export const NEWS_CATEGORIES: NewsCategory[] = [
  'All',
  'Campus',
  'Tech',
  'Academic',
  'Career',
  'Events',
];

export const MOCK_NEWS_ARTICLES: NewsArticle[] = [
  {
    id: 'news-1',
    title: 'University Senate Approves Modern Digital Examination System & Revised Guidelines',
    summary: 'The academic board has finalized guidelines for digital assessments, offering expanded revision periods and updated testing centers across campus.',
    content: `The University Senate held its quarterly academic summit today, approving new provisions designed to streamline student assessments and testing schedules.\n\nKey Highlights of the Decision:\n1. Digital Assessment Centers: All computer-based test labs will feature upgraded power backups and high-speed local servers to prevent exam interruptions.\n2. Timetable Buffer Days: A mandatory 48-hour buffer will be observed between major faculty core examinations to give students adequate revision time.\n3. Digital Result Verifications: Grades will be published via the student portal with automated GPA recalculations.\n\nFaculty representatives welcomed the changes, noting that student feedback over the past semester played a central role in shaping the modern policies. Students are advised to consult their departmental boards for course-specific assessment timetables.`,
    category: 'Campus',
    source: 'Campus Press Bureau',
    author: 'Prof. E. Adeyemi, Senate Secretary',
    publishedAt: '2 hours ago',
    readTime: '3 min read',
    isFeatured: true,
    isBreaking: true,
  },
  {
    id: 'news-2',
    title: 'Google & Top Tech Hubs Launch 2026 Student AI & Cloud Fellowship Program',
    summary: 'Eligible students in computer science, software engineering, and related fields can now apply for fully-funded mentorships, cloud credits, and internships.',
    content: `Applications have officially opened for the annual AI & Cloud Engineering Student Fellowship, sponsored by leading technology organizations in partnership with university computer science faculties.\n\nWhat the Fellowship Includes:\n- 12 weeks of hands-on mentorship with senior machine learning engineers.\n- Unlimited Google Cloud Platform (GCP) credits for academic and research projects.\n- Direct interview pipeline for summer 2026 software engineering and data science internships.\n- Certificate of completion recognized by international tech employers.\n\nInterested students should prepare their GitHub portfolio, academic transcript, and a short 250-word statement on an engineering problem they wish to solve. Submissions close on the 28th of this month.`,
    category: 'Tech',
    source: 'Tech Insider Campus',
    author: 'Adaobi Vance, Tech Lead',
    publishedAt: '5 hours ago',
    readTime: '4 min read',
    isFeatured: true,
  },
  {
    id: 'news-3',
    title: 'Central Science & Engineering Library Extends 24/7 Quiet Hours Ahead of Mid-Terms',
    summary: 'Starting this Monday, the Central Library and Digital Learning Commons will operate round-the-clock with free campus night shuttle service.',
    content: `To support students preparing for upcoming mid-term tests and group assignments, the University Library Management has announced 24/7 opening hours effective next week.\n\nFacilities Available Around the Clock:\n- Silent study cubicles on Floors 2 and 3.\n- Collaborative group conference rooms (available via 1-hour advance online booking).\n- High-speed campus Wi-Fi with backup generator power.\n- Security patrols and regular campus shuttle stops at the main library gate every 30 minutes.\n\nStudents are reminded to have their institutional student ID cards ready at the entrance turnstiles.`,
    category: 'Academic',
    source: 'Library Affairs',
    author: 'Dr. Marcus Bello',
    publishedAt: 'Yesterday',
    readTime: '2 min read',
  },
  {
    id: 'news-4',
    title: 'Annual Campus Hackathon & Innovation Fair Announced: $15,000 in Seed Prizes',
    summary: 'Teams of up to 4 students can register to build groundbreaking applications in FinTech, EdTech, and Healthcare over a thrilling 48-hour sprint.',
    content: `The Student Technology Society (STS) has unveiled the dates for this year's 48-Hour Innovation Hackathon, themed "Building for Emerging Markets".\n\nEvent Schedule:\n- Day 1: Keynote presentations, problem statement releases, and team formation.\n- Day 2: 24-hour non-stop prototyping with mentor feedback sessions.\n- Day 3: Pitching before a panel of venture capitalists and faculty deans, followed by the grand prize ceremony.\n\nFood, refreshments, high-speed fiber internet, and sleeping pods will be provided on-site. Registrations are open to all departments.`,
    category: 'Events',
    source: 'Innovation Hub',
    author: 'Student Tech Society',
    publishedAt: 'Yesterday',
    readTime: '3 min read',
  },
  {
    id: 'news-5',
    title: 'Career Development Center Hosts Virtual Resume & Interview Masterclass This Friday',
    summary: 'Learn how to pass Applicant Tracking Systems (ATS), craft impactful LinkedIn profiles, and ace technical coding and behavioral interviews.',
    content: `Securing an internship requires more than high grades; practical presentation and interview confidence are decisive factors.\n\nThe Career Services unit will host an intensive virtual workshop covering:\n- Structuring CVs using the STAR (Situation, Task, Action, Result) methodology.\n- How hiring managers scan GitHub repositories and personal portfolio websites.\n- Live mock interview demonstrations with constructive critique.\n\nAll attendees will receive a free bundle of verified tech resume templates and a checklist for behavioral questions. Attendance links will be distributed through class WhatsApp groups and student emails.`,
    category: 'Career',
    source: 'Career Services',
    author: 'Sarah Jenkins, Talent Director',
    publishedAt: '2 days ago',
    readTime: '2 min read',
  },
  {
    id: 'news-6',
    title: 'Student Health & Wellness Week: Free Health Screenings & Mental Wellbeing Talks',
    summary: 'University health center offers free eye tests, wellness checks, stress management workshops, and meditation classes all week.',
    content: `Balancing academic rigor with physical and mental wellness is crucial for peak student performance. Next week marks the campus-wide Health & Wellness awareness drive.\n\nActivities Include:\n- Daily free vision screening and blood pressure checks at the sports center.\n- Guided mindfulness and stress reduction sessions led by certified counselors.\n- Nutrition workshops focusing on healthy eating on a student budget.\n\nAll students are encouraged to drop by during lecture breaks.`,
    category: 'Campus',
    source: 'Wellness Directorate',
    author: 'Health Services Board',
    publishedAt: '3 days ago',
    readTime: '2 min read',
  },
];

const BOOKMARKS_STORAGE_KEY = '@lecta_news_bookmarks';

export async function getBookmarkedNewsIds(): Promise<string[]> {
  try {
    const raw = await safeStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw, null as any);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function toggleBookmarkNews(articleId: string): Promise<boolean> {
  try {
    const current = await getBookmarkedNewsIds();
    let updated: string[];
    let isBookmarked: boolean;
    if (current.includes(articleId)) {
      updated = current.filter((id) => id !== articleId);
      isBookmarked = false;
    } else {
      updated = [...current, articleId];
      isBookmarked = true;
    }
    await safeStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(updated));
    return isBookmarked;
  } catch {
    return false;
  }
}
