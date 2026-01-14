
import { useState, useRef, useEffect, useCallback } from 'react';
import { Question, Section } from '../types';

declare const pdfjsLib: any;
declare const Tesseract: any; 

interface CropBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface ProcessItem {
    id: string;
    file: File;
    fileName: string;
    status: 'pending' | 'processing' | 'completed' | 'error';
    progress: number;
    failedExtractions: number;
}

interface ProcessorConfig {
    questionBox: CropBox;
    answerBox: CropBox;
}

export const useQuantitativeProcessor = (
    onAddTest: (section: Section, testName: string, bankKey: string, categoryKey: string, sourceText: string) => Promise<string>,
    onAddQuestionsToTest: (section: Section, testId: string, questions: Omit<Question, 'id'>[]) => Promise<void>
) => {
    const [queue, setQueue] = useState<ProcessItem[]>([]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [currentConfig, setCurrentConfig] = useState<ProcessorConfig | null>(null);
    const processingRef = useRef(false);

    /**
     * وظيفة استخراج الإجابة:
     * تركز على ما بعد جملة "الإجابة الصحيحة" وتتعرف على "أ" حتى لو قرئت بشكل خاطئ.
     */
    const extractAnswerLetter = async (canvas: HTMLCanvasElement): Promise<string> => {
        try {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                // تحسين الصورة قبل الـ OCR (زيادة الحدة والتباين)
                ctx.globalCompositeOperation = 'difference';
                ctx.fillStyle = 'white';
                ctx.globalCompositeOperation = 'source-over';
            }

            const { data: { text } } = await Tesseract.recognize(canvas, 'ara');
            
            // تنظيف النص وتبسيطه للبحث
            const cleanText = text
                .replace(/[\u064B-\u065F]/g, "") // إزالة التشكيل
                .replace(/\s+/g, " ")           // توحيد المسافات
                .trim();

            console.log(`[OCR RAW]: ${cleanText}`);

            /**
             * البحث عن الحرف بعد "الإجابة الصحيحة"
             * النمط يشمل: (الإجابة/الاجابة) + (الصحيحة/الصحيحه) + (حرف)
             * الحرف الملتقط قد يكون [أاإآ] أو [1, l, I] في حالات الخطأ
             */
            const pattern = /(?:الإجابة|الاجابة)\s*(?:الصحيحة|الصحيحه)\s*[:：\s-]*\s*([أاإآبجدl1I])/i;
            const match = cleanText.match(pattern);

            if (match && match[1]) {
                const char = match[1].toLowerCase();
                
                // تحويل كل أشكال الألف والرموز المشابهة لها إلى "أ"
                if (['أ', 'ا', 'إ', 'آ', 'l', '1', 'i'].includes(char)) return 'أ';
                if (char === 'ب') return 'ب';
                if (char === 'ج' || char === 'ح') return 'ج';
                if (char === 'د') return 'د';
            }

            // محاولة ثانية: إذا لم يجد الجملة كاملة، يبحث عن أي حرف [أبجد] وحيد في النص
            const fallbackPattern = /\s([أاإآبجدl1I])\s*$/i;
            const fallbackMatch = cleanText.match(fallbackPattern);
            if (fallbackMatch && fallbackMatch[1]) {
                const char = fallbackMatch[1].toLowerCase();
                if (['أ', 'ا', 'إ', 'آ', 'l', '1', 'i'].includes(char)) return 'أ';
                if (char === 'ب') return 'ب';
                if (char === 'ج' || char === 'ح') return 'ج';
                if (char === 'د') return 'د';
            }

            return '?';
        } catch (error) {
            console.error("[OCR ERROR]", error);
            return '?';
        }
    };

    const processNextItem = useCallback(async () => {
        if (processingRef.current || !currentConfig) return;
        
        const nextItem = queue.find(i => i.status === 'pending');
        if (!nextItem) {
            setIsProcessing(false);
            return;
        }

        processingRef.current = true;
        setIsProcessing(true);

        setQueue(prev => prev.map(i => i.id === nextItem.id ? { ...i, status: 'processing' } : i));

        try {
            const arrayBuffer = await nextItem.file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
            const testName = nextItem.fileName.replace(/\.pdf$/i, '').trim();
            
            const testId = await onAddTest('quantitative', testName, '', '', `المصدر: ${nextItem.fileName}`);
            
            let currentBatch: Omit<Question, 'id'>[] = [];
            let failedCount = 0;
            const startPage = 2; 
            const totalPages = pdf.numPages;

            for (let pageNum = startPage; pageNum <= totalPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                
                // مقياس 4.0 لضمان دقة OCR عالية جداً
                const viewport = page.getViewport({ scale: 4.0 });
                const canvasFull = document.createElement('canvas');
                canvasFull.width = viewport.width;
                canvasFull.height = viewport.height;
                await page.render({ canvasContext: canvasFull.getContext('2d')!, viewport: viewport }).promise;

                const scaleFactor = 4.0 / 2.0; 

                // قص السؤال
                const qCanvas = document.createElement('canvas');
                qCanvas.width = currentConfig.questionBox.width * scaleFactor;
                qCanvas.height = currentConfig.questionBox.height * scaleFactor;
                qCanvas.getContext('2d')!.drawImage(
                    canvasFull,
                    currentConfig.questionBox.x * scaleFactor, currentConfig.questionBox.y * scaleFactor,
                    currentConfig.questionBox.width * scaleFactor, currentConfig.questionBox.height * scaleFactor,
                    0, 0, qCanvas.width, qCanvas.height
                );

                // قص منطقة الإجابة
                const aCanvas = document.createElement('canvas');
                aCanvas.width = currentConfig.answerBox.width * scaleFactor;
                aCanvas.height = currentConfig.answerBox.height * scaleFactor;
                aCanvas.getContext('2d')!.drawImage(
                    canvasFull,
                    currentConfig.answerBox.x * scaleFactor, currentConfig.answerBox.y * scaleFactor,
                    currentConfig.answerBox.width * scaleFactor, currentConfig.answerBox.height * scaleFactor,
                    0, 0, aCanvas.width, aCanvas.height
                );

                const extractedLetter = await extractAnswerLetter(aCanvas);
                if (extractedLetter === '?') failedCount++;

                currentBatch.push({
                    questionText: `سؤال رقم ${pageNum - startPage + 1}`,
                    questionImage: qCanvas.toDataURL('image/webp', 0.8), 
                    verificationImage: aCanvas.toDataURL('image/webp', 0.6),
                    options: ['أ', 'ب', 'ج', 'د'],
                    correctAnswer: extractedLetter,
                    order: pageNum - startPage
                });

                if (currentBatch.length >= 3 || pageNum === totalPages) {
                    await onAddQuestionsToTest('quantitative', testId, currentBatch);
                    currentBatch = [];
                }
                
                const progress = Math.round(((pageNum - startPage + 1) / (totalPages - startPage + 1)) * 100);
                setQueue(prev => prev.map(item => item.id === nextItem.id ? { ...item, progress, failedExtractions: failedCount } : item));
            }

            setQueue(prev => prev.map(item => item.id === nextItem.id ? { ...item, status: 'completed', progress: 100, failedExtractions: failedCount } : item));

        } catch (error) {
            console.error("[Processor Error]", error);
            setQueue(prev => prev.map(item => item.id === nextItem.id ? { ...item, status: 'error' } : item));
        } finally {
            processingRef.current = false;
        }
    }, [queue, currentConfig, onAddTest, onAddQuestionsToTest]);

    useEffect(() => {
        if (!processingRef.current && queue.some(i => i.status === 'pending')) {
            processNextItem();
        }
    }, [queue, processNextItem]);

    return { 
        queue, 
        isProcessing, 
        addFilesToQueue: (files: File[], config: ProcessorConfig) => {
            setCurrentConfig(config);
            const items: ProcessItem[] = files.map(f => ({
                id: `job_${Date.now()}_${Math.random()}`,
                file: f,
                fileName: f.name,
                status: 'pending',
                progress: 0,
                failedExtractions: 0
            }));
            setQueue(prev => [...prev, ...items]);
        }, 
        clearCompleted: () => setQueue(prev => prev.filter(i => i.status !== 'completed')),
        cancelAll: () => { setQueue([]); setIsProcessing(false); processingRef.current = false; }
    };
};
