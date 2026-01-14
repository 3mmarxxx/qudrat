
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ArrowRightIcon, UploadCloudIcon, SaveIcon, SettingsIcon, FileTextIcon, PlayIcon, CheckCircleIcon, TrashIcon, MinusCircleIcon, PenIcon, XCircleIcon, ClockIcon, BookOpenIcon, InfoIcon } from './Icons';
import { Question, Test, AppData, Section } from '../types';
import { storageService } from '../services/storageService';

declare const pdfjsLib: any;

interface QuantitativeManagementViewProps {
    onBack: () => void;
    onStartTest: (test: Test, returnTo?: string) => void;
    data: AppData;
    onAddTest: (section: Section, testName: string, bankKey?: string, categoryKey?: string, sourceText?: string) => Promise<string>;
    onAddQuestionsToTest: (section: Section, testId: string, questions: Omit<Question, 'id'>[], bankKey?: string, categoryKey?: string) => Promise<void>;
    onAddDelayedReview?: (section: Section, q: Question, context: any) => Promise<void>;
    onAddSpecialLawReview?: (section: Section, q: Question, context: any) => Promise<void>;
    onUpdateQuestionAnswer: (section: Section, testId: string, questionId: string, newAnswer: string, bankKey?: string, categoryKey?: string) => void;
    onDeleteTests: (section: Section, testIds: string[]) => Promise<void>;
    processorQueue: any[]; 
    isProcessorWorking: boolean;
    onAddFilesToQueue: (files: File[], config: any) => void;
    onClearCompleted: () => void;
    onStopProcessing: () => void; 
    onSelectTest?: (testId: string) => void;
}

interface CropBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

type ViewMode = 'upload' | 'calibrate' | 'details';
type CropMode = 'none' | 'question' | 'answer';

const STORAGE_KEY_CROP_CONFIG = 'qudrat_crop_v3_stable';
const STORAGE_KEY_REF_IMAGE = 'qudrat_quant_ref_image';
const STORAGE_KEY_STAGED_FILES = 'qudrat_quant_staged_blobs_v2';

const toArabic = (n: number | string) => ('' + n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[parseInt(d)]);

export const QuantitativeManagementView: React.FC<QuantitativeManagementViewProps> = ({ 
    onBack, onStartTest, data, onUpdateQuestionAnswer,
    processorQueue, onAddFilesToQueue, onSelectTest, onClearCompleted, onStopProcessing
}) => {
    
    const [cropConfig, setCropConfig] = useState<{ questionBox: CropBox | null, answerBox: CropBox | null }>(() => {
        const saved = localStorage.getItem(STORAGE_KEY_CROP_CONFIG);
        return saved ? JSON.parse(saved) : { questionBox: null, answerBox: null };
    });

    const [viewMode, setViewMode] = useState<ViewMode>(() => (localStorage.getItem('qudrat_last_view_mode') as ViewMode) || 'upload');
    const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
    const [stagedFiles, setStagedFiles] = useState<File[]>([]);
    const [referenceImage, setReferenceImage] = useState<string | null>(null);
    const [currentCropMode, setCurrentCropMode] = useState<CropMode>('none');
    const [isLoadingPersisted, setIsLoadingPersisted] = useState(true);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [startPos, setStartPos] = useState<{x: number, y: number} | null>(null);

    useEffect(() => {
        const loadPersistedData = async () => {
            try {
                const savedRefImage = await storageService.getItem<string>(STORAGE_KEY_REF_IMAGE);
                if (savedRefImage) setReferenceImage(savedRefImage);

                const savedBlobs = await storageService.getItem<{ name: string, blob: Blob }[]>(STORAGE_KEY_STAGED_FILES);
                if (savedBlobs && savedBlobs.length > 0) {
                    const files = savedBlobs.map(item => new File([item.blob], item.name, { type: 'application/pdf' }));
                    setStagedFiles(files);
                }
            } catch (e) {
                console.error("Error loading persisted staged files:", e);
            } finally {
                setIsLoadingPersisted(false);
            }
        };
        loadPersistedData();
    }, []);

    useEffect(() => {
        if (isLoadingPersisted) return;
        const saveFiles = async () => {
            if (stagedFiles.length > 0) {
                const blobs = stagedFiles.map(f => ({ name: f.name, blob: f as Blob }));
                await storageService.setItem(STORAGE_KEY_STAGED_FILES, blobs);
            } else {
                await storageService.removeItem(STORAGE_KEY_STAGED_FILES);
            }
        };
        saveFiles();
    }, [stagedFiles, isLoadingPersisted]);

    const sortedTests = useMemo(() => {
        return [...data.tests.quantitative].sort((a, b) => {
            const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            if (timeB === timeA) return b.id.localeCompare(a.id);
            return timeB - timeA;
        });
    }, [data.tests.quantitative]);

    useEffect(() => {
        if (selectedTestId && onSelectTest) {
            onSelectTest(selectedTestId);
        }
    }, [data.tests.quantitative.length, selectedTestId]);

    const selectedTest = useMemo(() => data.tests.quantitative.find(t => t.id === selectedTestId) || null, [data.tests.quantitative, selectedTestId]);

    const handleSaveConfig = () => {
        if (!cropConfig.questionBox || !cropConfig.answerBox) {
            alert("يرجى تحديد المربعات أولاً.");
            return;
        }
        localStorage.setItem(STORAGE_KEY_CROP_CONFIG, JSON.stringify(cropConfig));
        alert("تم حفظ إحداثيات القص بنجاح.");
    };

    const handleReferenceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            try {
                const arrayBuffer = await file.arrayBuffer();
                const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
                const pdf = await loadingTask.promise;
                const page = await pdf.getPage(pdf.numPages > 1 ? 2 : 1);
                const viewport = page.getViewport({ scale: 2.0 }); 
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                if (context) {
                    await page.render({ canvasContext: context, viewport: viewport } as any).promise;
                    const base64 = canvas.toDataURL('image/jpeg', 0.9);
                    setReferenceImage(base64);
                }
            } catch (error) { alert('خطأ في معالجة الملف'); }
        }
    };

    const drawCanvas = (ctx: CanvasRenderingContext2D | null, img: HTMLImageElement) => {
        if (!ctx) return;
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.drawImage(img, 0, 0);
        if (cropConfig.questionBox) {
            ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4;
            ctx.strokeRect(cropConfig.questionBox.x, cropConfig.questionBox.y, cropConfig.questionBox.width, cropConfig.questionBox.height);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
            ctx.fillRect(cropConfig.questionBox.x, cropConfig.questionBox.y, cropConfig.questionBox.width, cropConfig.questionBox.height);
        }
        if (cropConfig.answerBox) {
            ctx.strokeStyle = '#34d399'; ctx.lineWidth = 4;
            ctx.strokeRect(cropConfig.answerBox.x, cropConfig.answerBox.y, cropConfig.answerBox.width, cropConfig.answerBox.height);
            ctx.fillStyle = 'rgba(52, 211, 153, 0.2)';
            ctx.fillRect(cropConfig.answerBox.x, cropConfig.answerBox.y, cropConfig.answerBox.width, cropConfig.answerBox.height);
        }
    };

    useEffect(() => {
        if (viewMode === 'calibrate' && referenceImage && canvasRef.current) {
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d');
            const img = new Image();
            img.src = referenceImage;
            img.onload = () => {
                canvas.width = img.width;
                canvas.height = img.height;
                drawCanvas(ctx, img);
            };
        }
    }, [viewMode, referenceImage, cropConfig]);

    const startProcessing = () => {
        const savedConfig = localStorage.getItem(STORAGE_KEY_CROP_CONFIG);
        if (!savedConfig) { 
            alert('يجب ضبط القص أولاً.'); 
            setViewMode('calibrate');
            return; 
        }
        onAddFilesToQueue(stagedFiles, JSON.parse(savedConfig));
        setStagedFiles([]); 
    };

    return (
        <div className="bg-bg min-h-screen flex flex-col text-right" dir="rtl">
            <header className="bg-surface/80 backdrop-blur-lg p-4 sticky top-0 z-20 border-b border-border">
                <div className="container mx-auto flex items-center justify-between">
                    <div className="flex items-center">
                        <button onClick={onBack} className="p-2 rounded-full hover:bg-zinc-700 transition-colors">
                            <ArrowRightIcon className="w-6 h-6 text-text-muted rotate-180"/>
                        </button>
                        <h1 className="text-xl md:text-2xl font-bold text-text mx-auto pr-4">إدارة القسم الكمي</h1>
                    </div>
                    <div className="flex gap-2">
                        <button onClick={() => setViewMode('calibrate')} className={`px-4 py-2 rounded-md transition-all ${viewMode === 'calibrate' ? 'bg-primary text-bg font-black' : 'bg-zinc-700 text-text-muted hover:bg-zinc-600'}`}>ضبط القص</button>
                        <button onClick={() => setViewMode('upload')} className={`px-4 py-2 rounded-md transition-all ${viewMode === 'upload' ? 'bg-primary text-bg font-black' : 'bg-zinc-700 text-text-muted hover:bg-zinc-600'}`}>رفع ملفات</button>
                    </div>
                </div>
            </header>

            <div className="flex-grow flex flex-row overflow-hidden h-[calc(100vh-70px)]">
                <aside className="w-1/4 p-4 border-l border-border overflow-y-auto bg-zinc-900/30 custom-scrollbar">
                    <h2 className="font-bold text-lg text-primary mb-4">الاختبارات ({toArabic(sortedTests.length)})</h2>
                    <div className="space-y-2">
                        {sortedTests.map(test => {
                            const isActive = selectedTestId === test.id;
                            const questionCount = test.questions?.length || 0;
                            // حساب عدد الأسئلة التي لم يتم استخراج إجاباتها
                            const unextractedCount = test.questions?.filter(q => q.correctAnswer === '?').length || 0;

                            return (
                                <div key={test.id} 
                                    onClick={() => { setSelectedTestId(test.id); setViewMode('details'); if(onSelectTest) onSelectTest(test.id); }}
                                    className={`p-3 rounded-lg border-2 transition-all cursor-pointer ${isActive ? 'bg-primary/10 border-primary shadow-lg shadow-primary/20' : 'bg-surface border-border hover:border-zinc-500'}`}>
                                    <p className={`truncate font-bold text-sm ${isActive ? 'text-primary' : 'text-text'}`}>{test.name}</p>
                                    <div className="flex flex-col gap-1 mt-2">
                                        <div className="text-[10px] text-text-muted font-bold">{toArabic(questionCount)} سؤال</div>
                                        {unextractedCount > 0 && (
                                            <div className="text-[9px] bg-red-900/60 text-white px-2 py-1 rounded font-bold border border-red-500/30 flex items-center gap-1">
                                                <XCircleIcon className="w-2.5 h-2.5" />
                                                <span>{toArabic(unextractedCount)} إجابة لم تستخرج</span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </aside>

                <main className="w-full md:w-3/4 p-4 md:p-6 overflow-y-auto custom-scrollbar bg-bg/50">
                    {viewMode === 'calibrate' ? (
                        <div className="bg-surface p-6 rounded-xl border border-border">
                            <div className="flex items-center justify-between mb-6">
                                <h2 className="text-2xl font-bold text-primary">معايرة مناطق القص</h2>
                                <div className="flex gap-2">
                                    <button onClick={() => { setReferenceImage(null); storageService.removeItem(STORAGE_KEY_REF_IMAGE); }} className="bg-zinc-700 text-white px-4 py-2 rounded-lg font-bold text-sm">مسح الصورة</button>
                                    <button onClick={handleSaveConfig} className="bg-success text-bg px-8 py-3 rounded-lg font-black text-lg shadow-lg flex items-center gap-2 hover:scale-105 transition-transform"><SaveIcon className="w-5 h-5" /> حفظ التحديدات</button>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-4 mb-6 p-4 bg-zinc-900/50 rounded-lg">
                                <label className="bg-zinc-700 px-4 py-2 rounded-lg cursor-pointer hover:bg-zinc-600 font-bold text-sm">رفع ملف للمعاينة<input type="file" accept="application/pdf" onChange={handleReferenceFileChange} className="hidden" /></label>
                                <button onClick={() => setCurrentCropMode('question')} className={`px-4 py-2 rounded-lg font-bold text-sm ${currentCropMode === 'question' ? 'bg-primary text-bg shadow-md shadow-primary/20' : 'bg-zinc-800 text-primary'}`}>تحديد السؤال</button>
                                <button onClick={() => setCurrentCropMode('answer')} className={`px-4 py-2 rounded-lg font-bold text-sm ${currentCropMode === 'answer' ? 'bg-accent text-bg shadow-md shadow-accent/20' : 'bg-zinc-800 text-accent'}`}>تحديد الإجابة</button>
                            </div>
                            <div className="bg-zinc-950 rounded-xl p-4 overflow-auto max-h-[800px] border-2 border-zinc-800 relative">
                                {referenceImage ? <canvas ref={canvasRef} onMouseDown={(e) => { if(currentCropMode==='none') return; const rect = canvasRef.current!.getBoundingClientRect(); setStartPos({x:e.clientX-rect.left, y:e.clientY-rect.top}); setIsDrawing(true); }} onMouseMove={(e) => { if(!isDrawing || !startPos) return; const rect = canvasRef.current!.getBoundingClientRect(); const ctx = canvasRef.current!.getContext('2d')!; const img = new Image(); img.src = referenceImage; drawCanvas(ctx, img); ctx.strokeStyle = currentCropMode==='question'?'#38bdf8':'#34d399'; ctx.strokeRect(startPos.x, startPos.y, (e.clientX-rect.left)-startPos.x, (e.clientY-rect.top)-startPos.y); }} onMouseUp={(e) => { if(!isDrawing || !startPos) return; const rect = canvasRef.current!.getBoundingClientRect(); const currentX = e.clientX-rect.left; const currentY = e.clientY-rect.top; const box = {x:Math.min(startPos.x, currentX), y:Math.min(startPos.y, currentY), width:Math.abs(currentX-startPos.x), height:Math.abs(currentY-startPos.y)}; setCropConfig(prev => currentCropMode==='question'?{...prev, questionBox:box}:{...prev, answerBox:box}); setIsDrawing(false); setStartPos(null); setCurrentCropMode('none'); }} className="cursor-crosshair bg-white mx-auto shadow-2xl" /> : <div className="text-center py-32 opacity-30 flex flex-col items-center gap-4"><FileTextIcon className="w-20 h-20"/><p className="text-xl font-bold">ارفع ملفاً للبدء بالمعايرة.</p></div>}
                            </div>
                        </div>
                    ) : viewMode === 'upload' ? (
                        <div className="space-y-6">
                            <div className="bg-surface p-8 rounded-xl border border-border shadow-xl">
                                <h2 className="text-2xl font-bold mb-6 text-primary flex items-center gap-2"><UploadCloudIcon /> رفع ملفات الاختبار (PDF)</h2>
                                <div className="p-16 border-2 border-dashed border-zinc-700 rounded-2xl text-center bg-zinc-900/30">
                                    <label className="bg-primary text-bg px-12 py-4 rounded-xl cursor-pointer font-black text-lg inline-block shadow-xl hover:scale-105 transition-transform">اختر الملفات<input type="file" accept="application/pdf" multiple onChange={(e) => e.target.files && setStagedFiles(Array.from(e.target.files))} className="hidden" /></label>
                                </div>
                                {stagedFiles.length > 0 && (
                                    <div className="mt-8 space-y-4">
                                        <h3 className="font-black text-lg">الملفات المختارة ({toArabic(stagedFiles.length)})</h3>
                                        <div className="max-h-60 overflow-y-auto space-y-2">
                                            {stagedFiles.map((f, i) => <div key={i} className="flex justify-between items-center text-sm p-4 bg-zinc-800 rounded-xl border border-zinc-700"><span className="font-bold">{f.name}</span><button onClick={() => setStagedFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-danger hover:scale-125 transition-transform"><XCircleIcon /></button></div>)}
                                        </div>
                                        <button onClick={startProcessing} className="w-full py-5 bg-accent text-bg rounded-2xl font-black text-xl shadow-2xl transition-all flex items-center justify-center gap-3 hover:brightness-110 active:scale-95"><PlayIcon /> بدء المعالجة</button>
                                    </div>
                                )}
                            </div>
                            {processorQueue.length > 0 && (
                                <div className="bg-surface p-8 rounded-xl border border-border shadow-xl">
                                    <div className="flex justify-between items-center mb-8"><h2 className="text-2xl font-black text-gold">حالة المعالجة الحالية</h2><button onClick={onClearCompleted} className="px-4 py-2 bg-zinc-700 rounded-lg text-sm font-bold">مسح المكتمل</button></div>
                                    <div className="space-y-4">
                                        {processorQueue.map(item => (
                                            <div key={item.id} className="bg-zinc-900/50 p-5 rounded-2xl border-2 border-zinc-800">
                                                <div className="flex justify-between items-center mb-4">
                                                    <span className="text-md font-black">{item.fileName}</span>
                                                    <div className="flex items-center gap-2">
                                                        {item.failedExtractions > 0 && (
                                                            <span className="text-[10px] bg-red-900/40 text-red-400 px-2 py-0.5 rounded font-bold border border-red-500/20">
                                                                فشل استخراج {toArabic(item.failedExtractions)}
                                                            </span>
                                                        )}
                                                        <span className={`text-xs font-black px-3 py-1 rounded-full ${item.status === 'completed' ? 'bg-success/20 text-success' : item.status === 'error' ? 'bg-danger/20 text-danger' : 'bg-primary/20 text-primary'}`}>
                                                            {item.status === 'completed' ? 'مكتمل ✅' : item.status === 'error' ? 'خطأ ❌' : `جاري العمل (${toArabic(item.progress)}%)`}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="w-full bg-zinc-800 rounded-full h-4 overflow-hidden"><div className={`h-full transition-all duration-300 ${item.status === 'error' ? 'bg-danger' : 'bg-primary'}`} style={{ width: `${item.progress}%` }}></div></div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : selectedTest && (
                        <div className="space-y-8 pb-32">
                             <div className="bg-surface p-10 rounded-2xl border-2 border-border flex flex-col lg:flex-row justify-between items-center gap-8 shadow-2xl relative overflow-hidden group">
                                <div className="absolute top-0 right-0 w-3 h-full bg-primary"></div>
                                <div className="text-center lg:text-right w-full">
                                    <h2 className="text-5xl font-black text-primary mb-4">{selectedTest.name}</h2>
                                    <p className="text-2xl text-text-muted">{toArabic(selectedTest.questions?.length || 0)} سؤالاً في هذا الاختبار.</p>
                                    {selectedTest.questions?.some(q => q.correctAnswer === '?') && (
                                        <div className="mt-2 flex items-center justify-center lg:justify-start gap-2 text-red-400 font-bold bg-red-900/20 px-3 py-1 rounded-lg border border-red-500/30 w-fit">
                                            <InfoIcon className="w-4 h-4" />
                                            <span>يوجد إجابات تتطلب تحديداً يدوياً (؟)</span>
                                        </div>
                                    )}
                                </div>
                                <button onClick={() => onStartTest(selectedTest, 'quantitativeManagement')} className="w-full lg:w-auto bg-accent text-bg px-14 py-6 rounded-2xl font-black text-2xl hover:brightness-110 shadow-2xl transition-all flex items-center justify-center gap-4 hover:scale-105 active:scale-95"><PlayIcon className="w-8 h-8" /> دخول التدريب</button>
                            </div>
                            <div className="grid grid-cols-1 gap-10">
                                {selectedTest.questions?.length > 0 ? selectedTest.questions.map((q, idx) => (
                                    <div key={q.id} className={`bg-surface p-8 rounded-2xl border shadow-xl hover:border-primary/30 transition-all ${q.correctAnswer === '?' ? 'border-red-500/50 shadow-red-900/10' : 'border-border'}`}>
                                        <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-6">
                                            <div className="flex flex-col gap-1">
                                                <span className="font-black text-3xl text-gold">السؤال {toArabic(idx+1)}</span>
                                                {q.correctAnswer === '?' && <span className="text-xs text-red-400 font-bold">يرجى تحديد الإجابة يدوياً</span>}
                                            </div>
                                            <div className="flex items-center gap-6 bg-zinc-950 p-4 rounded-xl border border-zinc-800 shadow-inner">
                                                <span className="text-md text-text-muted font-black">الإجابة:</span>
                                                <select 
                                                    value={q.correctAnswer} 
                                                    onChange={e => onUpdateQuestionAnswer('quantitative', selectedTest.id, q.id, e.target.value)} 
                                                    className={`bg-zinc-800 border-2 rounded-xl px-8 py-3 text-3xl font-black focus:ring-accent focus:border-accent text-white cursor-pointer hover:border-accent transition-all shadow-lg ${q.correctAnswer === '?' ? 'border-red-500 animate-pulse' : 'border-zinc-700'}`}
                                                >
                                                    {['?','أ','ب','ج','د'].map(o=><option key={o} value={o}>{o}</option>)}
                                                </select>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-10">
                                            <div className="space-y-4"><p className="text-md text-primary font-black">صورة السؤال</p><div className="bg-white p-4 rounded-2xl border-4 border-zinc-800 shadow-2xl"><img src={q.questionImage} className="w-full h-auto rounded-lg" /></div></div>
                                            <div className="space-y-4"><p className="text-md text-accent font-black">صورة التحقق (المصدر)</p><div className="bg-white p-8 rounded-2xl border-4 border-zinc-800 flex items-center justify-center min-h-[300px] shadow-2xl"><img src={q.verificationImage} className="max-h-64 object-contain" /></div></div>
                                        </div>
                                    </div>
                                )) : <div className="text-center py-20 bg-zinc-900/50 rounded-2xl border-2 border-dashed border-zinc-800"><p className="text-2xl font-bold text-text-muted">هذا الاختبار لا يحتوي على أسئلة بعد.</p></div>}
                            </div>
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
};
