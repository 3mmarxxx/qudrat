
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AppData, Test, Section, Question, TestAttempt, Folder, VerbalTests, VERBAL_BANKS, VERBAL_CATEGORIES, FolderQuestion } from '../types';
import { storageService } from '../services/storageService';

const STORAGE_KEYS = {
    GLOBAL_TESTS: 'qudrat_local_tests_v1',
    USER_DATA: 'qudrat_local_user_data_v1'
};

const initialVerbalTests: VerbalTests = Object.keys(VERBAL_BANKS).reduce((acc, bankKey) => {
  acc[bankKey] = Object.keys(VERBAL_CATEGORIES).reduce((catAcc, catKey) => {
    catAcc[catKey] = [];
    return catAcc;
  }, {} as { [category: string]: Test[] });
  return acc;
}, {} as VerbalTests);

const initialQuantTests: Test[] = [];

export const getInitialData = (): AppData => ({
  tests: { quantitative: initialQuantTests, verbal: initialVerbalTests },
  folders: {
    quantitative: [{ id: 'mistakes_quantitative', name: 'مجلد الأخطاء', questions: [] }],
    verbal: [{ id: 'mistakes_verbal', name: 'مجلد الأخطاء', questions: [] }],
  },
  reviewTests: { quantitative: [], verbal: [] },
  history: [],
  reviewedQuestionIds: {},
});

// Placeholder functions with explicit types to ensure proper inference
const fetchTestQuestionsPlaceholder = async (testId: string): Promise<void> => {
  console.log('Fetching questions for:', testId);
};

const fetchAttemptDetailsPlaceholder = async (attemptId: string): Promise<any> => {
  console.log('Fetching attempt details for:', attemptId);
  return null;
};

// Define explicit return interface to resolve inference issues in consumers like App.tsx
export interface UseAppDataReturn {
  data: AppData;
  isLoading: boolean;
  addTest: (section: Section, testName: string, bankKey?: string, categoryKey?: string, sourceText?: string) => Promise<string>;
  addQuestionsToTest: (section: Section, testId: string, questions: Omit<Question, 'id'>[]) => Promise<void>;
  deleteTests: (section: Section, testIds: string[]) => Promise<void>;
  updateQuestionAnswer: (section: Section, testId: string, questionId: string, newAnswer: string, bankKey?: string, categoryKey?: string) => Promise<void>;
  addAttemptToHistory: (attempt: TestAttempt) => Promise<void>;
  reviewedQuestionIds: Set<string>;
  addDelayedQuestionToReview: (section: Section, q: Question, context: any) => Promise<void>;
  addSpecialLawQuestionToReview: (section: Section, q: Question, context: any) => Promise<void>;
  fetchTestQuestions: (testId: string) => Promise<void>;
  fetchAttemptDetails: (attemptId: string) => Promise<any>;
  deleteUserData: (userIdToDelete: string) => Promise<void>;
}

export const useAppData = (userId: string | null, isDevUser: boolean, isPreviewMode: boolean): UseAppDataReturn => {
  const [data, setData] = useState<AppData>(getInitialData());
  const [isLoading, setIsLoading] = useState(true);
  const isInitialMount = useRef(true);

  // تحميل البيانات عند البدء
  useEffect(() => {
    const loadData = async () => {
        setIsLoading(true);
        const savedTests = await storageService.getItem<AppData['tests']>(STORAGE_KEYS.GLOBAL_TESTS);
        const savedUserData = await storageService.getItem<Omit<AppData, 'tests'>>(STORAGE_KEYS.USER_DATA + (userId || 'guest'));
        
        setData({
            tests: savedTests || getInitialData().tests,
            ...(savedUserData || getInitialData())
        });
        setIsLoading(false);
    };
    loadData();
  }, [userId]);

  // حفظ تلقائي للاختبارات عند أي تغيير
  useEffect(() => {
    if (isInitialMount.current) {
        isInitialMount.current = false;
        return;
    }
    storageService.setItem(STORAGE_KEYS.GLOBAL_TESTS, data.tests);
  }, [data.tests]);

  // حفظ تلقائي لبيانات المستخدم
  useEffect(() => {
    if (!isLoading) {
        const { tests, ...userData } = data;
        storageService.setItem(STORAGE_KEYS.USER_DATA + (userId || 'guest'), userData);
    }
  }, [data.history, data.folders, data.reviewTests, data.reviewedQuestionIds, userId, isLoading]);

  const addTest = async (section: Section, testName: string, bankKey?: string, categoryKey?: string, sourceText?: string) => {
    const testId = `test_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newTest: Test = {
        id: testId,
        name: testName,
        section,
        questions: [],
        sourceText: sourceText || '',
        createdAt: new Date().toISOString(),
        bankKey,
        categoryKey
    };

    setData(prev => {
        const updatedTests = { ...prev.tests };
        if (section === 'quantitative') {
            updatedTests.quantitative = [newTest, ...updatedTests.quantitative];
        } else if (bankKey && categoryKey) {
            if (!updatedTests.verbal[bankKey]) updatedTests.verbal[bankKey] = {};
            if (!updatedTests.verbal[bankKey][categoryKey]) updatedTests.verbal[bankKey][categoryKey] = [];
            updatedTests.verbal[bankKey][categoryKey] = [newTest, ...updatedTests.verbal[bankKey][categoryKey]];
        }
        return { ...prev, tests: updatedTests };
    });

    return testId;
  };

  const addQuestionsToTest = async (section: Section, testId: string, newQuestions: Omit<Question, 'id'>[]) => {
    setData(prev => {
        const updatedTests = { ...prev.tests };
        const questionsWithIds = newQuestions.map((q, idx) => ({ 
            ...q, 
            id: `q_${testId}_${Date.now()}_${idx}` 
        }));

        const updateInList = (list: Test[]) => list.map(t => t.id === testId ? { ...t, questions: [...t.questions, ...questionsWithIds] } : t);

        if (section === 'quantitative') {
            updatedTests.quantitative = updateInList(updatedTests.quantitative);
        } else {
            const newVerbal = { ...updatedTests.verbal };
            Object.keys(newVerbal).forEach(bank => {
                const newBank = { ...newVerbal[bank] };
                Object.keys(newBank).forEach(cat => {
                    newBank[cat] = updateInList(newBank[cat]);
                });
                newVerbal[bank] = newBank;
            });
            updatedTests.verbal = newVerbal;
        }
        return { ...prev, tests: updatedTests };
    });
  };

  const updateQuestionAnswer = async (section: Section, testId: string, questionId: string, newAnswer: string, _bankKey?: string, _categoryKey?: string) => {
      setData(prev => {
          const updatedTests = { ...prev.tests };
          const updateInList = (list: Test[]) => list.map(t => t.id === testId ? {
              ...t,
              questions: t.questions.map(q => q.id === questionId ? { ...q, correctAnswer: newAnswer, isEdited: true } : q)
          } : t);

          if (section === 'quantitative') {
              updatedTests.quantitative = updateInList(updatedTests.quantitative);
          } else {
              const newVerbal = { ...updatedTests.verbal };
              Object.keys(newVerbal).forEach(bank => {
                  const newBank = { ...newVerbal[bank] };
                  Object.keys(newBank).forEach(cat => {
                      newBank[cat] = updateInList(newBank[cat]);
                  });
                  newVerbal[bank] = newBank;
              });
              updatedTests.verbal = newVerbal;
          }
          return { ...prev, tests: updatedTests };
      });
  };

  const deleteTests = async (section: Section, testIds: string[]) => {
      setData(prev => {
          const updatedTests = { ...prev.tests };
          const filterList = (list: Test[]) => list.filter(t => !testIds.includes(t.id));

          if (section === 'quantitative') {
              updatedTests.quantitative = filterList(updatedTests.quantitative);
          } else {
              const newVerbal = { ...updatedTests.verbal };
              Object.keys(newVerbal).forEach(bank => {
                  const newBank = { ...newVerbal[bank] };
                  Object.keys(newBank).forEach(cat => {
                      newBank[cat] = filterList(newBank[cat]);
                  });
                  newVerbal[bank] = newBank;
              });
              updatedTests.verbal = newVerbal;
          }
          return { ...prev, tests: updatedTests };
      });
  };

  const addAttemptToHistory = async (attempt: TestAttempt) => {
      setData(prev => ({
          ...prev,
          history: [attempt, ...prev.history].slice(0, 100)
      }));
  };

  const addDelayedQuestionToReview = async (section: Section, q: Question, context: any) => {
      setData(prev => {
          const reviewItem: FolderQuestion = {
              ...q,
              reviewType: 'delay',
              addedDate: new Date().toISOString(),
              sourceSection: section,
              ...context
          };
          
          const updatedReviewTests = { ...prev.reviewTests };
          if (!updatedReviewTests[section]) updatedReviewTests[section] = [{ id: `review_${section}`, name: 'مراجعة', questions: [], section }];
          
          const targetTest = { ...updatedReviewTests[section][0] };
          targetTest.questions = [...targetTest.questions, reviewItem];
          updatedReviewTests[section] = [targetTest];

          const updatedReviewedIds = { ...prev.reviewedQuestionIds, [q.id]: true };
          return { ...prev, reviewTests: updatedReviewTests, reviewedQuestionIds: updatedReviewedIds };
      });
  };

  const addSpecialLawQuestionToReview = async (section: Section, q: Question, context: any) => {
      setData(prev => {
          const reviewItem: FolderQuestion = {
              ...q,
              reviewType: 'specialLaw',
              addedDate: new Date().toISOString(),
              sourceSection: section,
              ...context
          };

          const updatedReviewTests = { ...prev.reviewTests };
          if (!updatedReviewTests[section]) updatedReviewTests[section] = [{ id: `review_${section}`, name: 'مراجعة', questions: [], section }];
          
          const targetTest = { ...updatedReviewTests[section][0] };
          targetTest.questions = [...targetTest.questions, reviewItem];
          updatedReviewTests[section] = [targetTest];

          const updatedReviewedIds = { ...prev.reviewedQuestionIds, [q.id]: true };
          return { ...prev, reviewTests: updatedReviewTests, reviewedQuestionIds: updatedReviewedIds };
      });
  };

  const reviewedQuestionIds = useMemo(() => {
    return new Set(Object.keys(data.reviewedQuestionIds || {}).filter(id => data.reviewedQuestionIds![id]));
  }, [data.reviewedQuestionIds]);

  const fetchTestQuestions = useCallback(async (testId: string): Promise<void> => {
    await fetchTestQuestionsPlaceholder(testId);
  }, []);

  const fetchAttemptDetails = useCallback(async (attemptId: string): Promise<any> => {
    return await fetchAttemptDetailsPlaceholder(attemptId);
  }, []);

  const deleteUserData = async (userIdToDelete: string) => {
    if (userIdToDelete === userId) {
        setData(getInitialData());
    }
    await storageService.removeItem(STORAGE_KEYS.USER_DATA + (userIdToDelete || 'guest'));
  };

  return { 
    data, isLoading, addTest, addQuestionsToTest, deleteTests, updateQuestionAnswer, 
    addAttemptToHistory, reviewedQuestionIds, addDelayedQuestionToReview, addSpecialLawQuestionToReview,
    fetchTestQuestions, 
    fetchAttemptDetails,
    deleteUserData
  };
};
