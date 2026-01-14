
export type Section = 'quantitative' | 'verbal';

export interface LoginRecord {
  loginTime: string;
  logoutTime: string | null;
  lastActive?: string;
}

export interface User {
  uid?: string;
  email: string;
  username: string;
  password?: string;
  isDeveloper?: boolean;
  registrationDate?: string;
  loginHistory?: LoginRecord[];
}

export const VERBAL_BANKS: { [key: string]: string } = {
  bank1: 'البنك الاول',
  bank2: 'البنك الثاني',
  bank3: 'البنك الثالث',
  bank4: 'البنك الرابع',
  bank5: 'البنك الخامس',
  bank6: 'البنك السادس',
};

export const VERBAL_CATEGORIES: { [key:string]: string } = {
  verbalAnalogy: 'التناظر اللفظي',
  sentenceCompletion: 'اكمال الجمل',
  contextualError: 'الخطا السياقي',
  readingComprehension: 'استيعاب المقروء',
  oddOneOut: 'المفرده الشاذه',
};


export interface Question {
  id: string;
  questionText: string;
  questionImage?: string;
  verificationImage?: string;
  options: string[];
  correctAnswer: string;
  order?: number;
  isEdited?: boolean;
}

export interface Test {
  id:string;
  name: string;
  questions: Question[];
  sourceText?: string;
  section?: Section;
  createdAt?: string; // أضيفت للترتيب
  bankKey?: string;
  categoryKey?: string;
}

export interface FolderQuestion extends Question {
  originalId?: string;
  userAnswer?: string;
  addedDate?: string;
  bankKey?: string;
  categoryKey?: string;
  testName?: string;
  originalQuestionIndex?: number;
  reviewType?: 'mistake' | 'delay' | 'specialLaw';
  sourceBank?: string;
  sourceSection?: string;
  sourceTest?: string;
}

export interface Folder {
  id: string;
  name: string;
  questions: FolderQuestion[];
}

export interface UserAnswer {
  questionId: string;
  answer: string;
}

export interface TestAttempt {
  id: string;
  testId: string;
  testName: string;
  section: Section;
  bankKey?: string;
  categoryKey?: string;
  date: string;
  score: number;
  totalQuestions: number;
  answers: UserAnswer[];
  questions: Question[];
  durationSeconds: number;
}

export interface VerbalTests {
  [bank: string]: {
    [category: string]: Test[];
  };
}

export interface AppData {
  tests: {
    quantitative: Test[];
    verbal: VerbalTests;
  };
  folders: {
    quantitative: Folder[];
    verbal: Folder[];
  };
  history: TestAttempt[];
  reviewTests: {
    quantitative: Test[];
    verbal: Test[];
  };
  reviewedQuestionIds?: { [originalQuestionId: string]: boolean };
}

export type ReviewDateFilter = 'today' | 'week' | 'month' | 'byDay' | 'byMonth' | null;
export type ReviewAttributeFilterType = 'all' | 'mistake' | 'delay' | 'specialLaw';

export interface ReviewAttributeFilters {
  bank: string[];
  category: string[];
  type: ReviewAttributeFilterType[];
  selectedTestIds: string[]; 
}

export type ReviewActiveFilterPanel = 'time' | 'attribute' | null;

export interface ReviewFilterState {
  activeTab: 'all' | 'mistake' | 'delay' | 'specialLaw' | 'other';
  dateFilter: ReviewDateFilter;
  attributeFilters: ReviewAttributeFilters;
  activePanel: ReviewActiveFilterPanel;
}
