import type { AcademicsLocaleCopy } from '../types.ts'

export const academicsCopy = {
  stats: [
    { value: '4.0', label: 'GPA', note: '4.0/4.0 · Unweighted' },
    { value: '1560', label: 'SAT Superscore', note: 'Reading and Writing 760 · Math 800' },
    { value: '108', label: 'TOEFL', note: 'R29 · L27 · S23 · W29' },
    { value: '8.0', label: 'IELTS', note: 'L8.5 · R8.5 · W7.5 · S6.5' }
  ],
  apScores: [
    { name: 'Calculus BC', en: 'Calculus BC', year: 'Grade 10', score: 5, status: 'done' },
    { name: 'Physics 1', en: 'Physics 1', year: 'Grade 10', score: 5, status: 'done' },
    { name: 'Computer Science A', en: 'Computer Science A', year: 'Grade 10', score: 5, status: 'done' },
    { name: 'Biology', en: 'Biology', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Chemistry', en: 'Chemistry', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Statistics', en: 'Statistics', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Environmental Science', en: 'Environmental Science', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Computer Science Principles', en: 'Computer Science Principles', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Microeconomics', en: 'Microeconomics', year: 'Grade 11', score: 5, status: 'done' },
    { name: 'Physics C: Mechanics', en: 'Physics C: Mechanics', year: 'Grade 12', score: null, status: 'pending' },
    { name: 'Physics C: Electricity and Magnetism', en: 'Physics C: Electricity and Magnetism', year: 'Grade 12', score: null, status: 'pending' },
    { name: 'Macroeconomics', en: 'Macroeconomics', year: 'Grade 12', score: null, status: 'pending' }
  ],
  sections: {
    scoreboard: { label: 'SCOREBOARD', title: 'Numbers record results.', accent: 'The work gives them context.', copy: 'GPA, standardized tests, and English scores make sustained work legible.' },
    apArchive: { label: 'AP ARCHIVE', title: 'AP results', accent: 'on record', copy: 'All nine completed AP exams received a score of 5. Three Grade 12 courses are in progress.', panelLabel: 'AP SCORE / 2024—2026 · 9 SCORES OF 5 · 3 IN PROGRESS', inProgressLabel: 'In Progress' }
  }
} satisfies AcademicsLocaleCopy
