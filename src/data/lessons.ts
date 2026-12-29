import type { Lesson, Student } from '../types';

export const HOME_LANGUAGES = [
  'Telugu',
  'Hindi',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Bengali',
  'Marathi',
  'Urdu',
  'Spanish',
  'English only',
] as const;

export const VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr', description: 'Warm teacher voice' },
  { id: 'Kore', label: 'Kore', description: 'Clear school coordinator' },
  { id: 'Puck', label: 'Puck', description: 'Friendly peer tutor' },
  { id: 'Charon', label: 'Charon', description: 'Calm headmaster voice' },
] as const;

export const LESSONS: Lesson[] = [
  {
    id: 'plants-water',
    subject: 'Science',
    grade: 'Grade 5',
    title: 'How Plants Drink Water',
    readingPassage:
      'Every plant needs water and sunlight to grow strong. Roots under the soil pull water upward through the stem. Green leaves use sunlight and air to make food for the whole plant.',
    summary:
      'Explains roots, stem, leaves, sunlight, and how plants absorb water from soil and make their own food.',
    imageUrl: '/src/assets/images/lesson_science_plants_1798574233413.jpg',
    studySteps: [
      'Listen to the reading passage once slowly.',
      'Say each new word aloud with the voice tutor.',
      'Explain in your own simple words what roots do.',
      'Answer one practice question aloud.',
    ],
    vocabulary: [
      { word: 'Absorb', simpleMeaning: 'To drink or soak up water', example: 'Roots absorb water from the wet soil.' },
      { word: 'Stem', simpleMeaning: 'The thin body holding up the plant', example: 'The stem carries water to the leaves.' },
      { word: 'Sunlight', simpleMeaning: 'Bright light from the sun', example: 'Leaves need sunlight to make food.' },
    ],
    starterQuestions: [
      'Can you explain how roots help a plant?',
      'What does the word absorb mean?',
      'Quiz me gently on this lesson.',
    ],
  },
  {
    id: 'everyday-sentences',
    subject: 'English',
    grade: 'Grade 4–6',
    title: 'Speaking Clearly in Class',
    readingPassage:
      'When you do not understand a word, it is good to ask politely. You can say, "Please explain that slowly." Speaking one short sentence each day builds confidence.',
    summary:
      'Helps students new to English medium ask questions politely, read aloud smoothly, and build classroom confidence.',
    studySteps: [
      'Repeat each polite classroom sentence twice.',
      'Practice replacing one word to make a new sentence.',
      'Tell the tutor one thing you did yesterday.',
    ],
    vocabulary: [
      { word: 'Politely', simpleMeaning: 'Speaking in a kind and respectful way', example: 'She asked the teacher politely for help.' },
      { word: 'Confidence', simpleMeaning: 'Believing that you can do it', example: 'Practice gives you confidence in English.' },
      { word: 'Sentence', simpleMeaning: 'A group of words giving a full idea', example: 'Write one short sentence in your notebook.' },
    ],
    starterQuestions: [
      'Help me practice asking my teacher to repeat slowly.',
      'How do I introduce myself in English?',
      'Correct my sentence gently when I speak.',
    ],
  },
  {
    id: 'fractions-basics',
    subject: 'Mathematics',
    grade: 'Grade 5',
    title: 'Fractions Made Simple',
    readingPassage:
      'A fraction shows equal parts of one whole thing. If you cut one roti into four equal pieces and eat one piece, you ate one-fourth. The bottom number counts all equal pieces.',
    summary:
      'Uses everyday food examples (roti, apple, mango) to teach numerator, denominator, halves, and quarters clearly.',
    studySteps: [
      'Picture one round roti shared equally with friends.',
      'Say numerator (top) and denominator (bottom) slowly.',
      'Solve two easy sharing questions by voice.',
    ],
    vocabulary: [
      { word: 'Equal', simpleMeaning: 'Exactly the same size', example: 'Cut the apple into two equal halves.' },
      { word: 'Quarter', simpleMeaning: 'One out of four equal parts', example: 'One quarter of four pieces is one piece.' },
      { word: 'Whole', simpleMeaning: 'One complete item before cutting', example: 'Four quarters make one whole roti.' },
    ],
    starterQuestions: [
      'Explain one-half and one-quarter with a mango example.',
      'Which number goes on top of a fraction?',
      'Give me an easy fraction question to answer aloud.',
    ],
  },
  {
    id: 'study-habits',
    subject: 'Study Skills',
    grade: 'All Grades',
    title: 'How to Study English Lessons',
    readingPassage:
      'Good learners read a small part every evening instead of trying to finish the whole book at once. First read the title, then circle three new words, and finally tell the story aloud to yourself.',
    summary:
      'Teaches new English-medium students a calm 20-minute daily routine: preview, underline 3 words, read aloud, and recall.',
    studySteps: [
      'Pick only one short page to study today.',
      'Circle three new words and ask their meanings.',
      'Say the main idea aloud without looking.',
    ],
    vocabulary: [
      { word: 'Routine', simpleMeaning: 'A habit you do the same way each day', example: 'A short study routine makes school easier.' },
      { word: 'Meaning', simpleMeaning: 'What a word stands for', example: 'Look up the meaning of any hard word.' },
      { word: 'Recall', simpleMeaning: 'Remembering something in your own words', example: 'Close your book and recall two facts.' },
    ],
    starterQuestions: [
      'Make a simple 20-minute evening study plan for me.',
      'How can I remember new English spellings easily?',
      'What should I do when a textbook page feels hard?',
    ],
  },
];

export const PARENT_SAMPLE_REPLIES = [
  {
    label: 'High fever (Fair)',
    text: 'Hello, Ananya has had a high fever for the past three days. The doctor asked her to rest at home until Friday.',
  },
  {
    label: 'Family hospital visit (Fair)',
    text: 'Sorry we missed school. His grandmother was admitted to the hospital and we had to travel out of town for three days.',
  },
  {
    label: 'Overslept & TV (Unfair)',
    text: 'He stayed up late watching cartoons and just did not want to wake up for school these three days.',
  },
] as const;

// Explicit sample roster (loaded ONLY when user clicks "Load Sample Class")
export const SAMPLE_STUDENTS_SEED: Array<Omit<Student, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [
  {
    name: 'Ananya Reddy',
    grade: 'Grade 5',
    section: 'A',
    homeLanguage: 'Telugu',
    parentName: 'Lakshmi Reddy',
    parentPhone: '+91 98480 21409',
    consecutiveAbsentDays: 3,
    attendanceStatus: 'call_required',
    recentTopic: 'How Plants Drink Water',
    notes: 'Moved from Telugu-medium last term; enjoys reading aloud slowly.',
  },
  {
    name: 'Rohan Kumar',
    grade: 'Grade 6',
    section: 'B',
    homeLanguage: 'Hindi',
    parentName: 'Suresh Kumar',
    parentPhone: '+91 98110 44218',
    consecutiveAbsentDays: 4,
    attendanceStatus: 'call_required',
    recentTopic: 'Fractions Made Simple',
    notes: 'Needs gentle encouragement on English word problems.',
  },
  {
    name: 'Kavya Nair',
    grade: 'Grade 4',
    section: 'A',
    homeLanguage: 'Malayalam',
    parentName: 'Meera Nair',
    parentPhone: '+91 94470 30112',
    consecutiveAbsentDays: 1,
    attendanceStatus: 'monitoring',
    recentTopic: 'Speaking Clearly in Class',
    notes: 'Participates well during voice practice.',
  },
  {
    name: 'Karthik Selvam',
    grade: 'Grade 5',
    section: 'B',
    homeLanguage: 'Tamil',
    parentName: 'Murugan Selvam',
    parentPhone: '+91 98400 77821',
    consecutiveAbsentDays: 0,
    attendanceStatus: 'present',
    recentTopic: 'How to Study English Lessons',
    notes: 'Practiced 12 new science vocabulary words this week.',
  },
];

export function deriveAttendanceStatus(
  days: number,
  current?: Student['attendanceStatus']
): Student['attendanceStatus'] {
  if (days === 0) return 'present';
  if (days >= 3) {
    if (current === 'excused' || current === 'followup_needed') return current;
    return 'call_required';
  }
  return 'monitoring';
}
