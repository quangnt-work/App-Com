import { useState, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { evaluateOffline } from '@/lib/shadowingEvaluator';
import type { ShadowingEvaluation, ShadowingSessionState, ShadowingSentence } from '@/types/shadowing';

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result ? result.split(',')[1] || '' : '';
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Xóa các tham số Adaptive Streak cũ vì hệ thống giờ mặc định là Mù (Blind)
async function evaluateWithAI(targetText: string, studentText: string, audioBlob?: Blob | null): Promise<ShadowingEvaluation> {
  let audioBase64: string | undefined;
  let mimeType: string | undefined;

  if (audioBlob && audioBlob.size > 0) {
    try {
      audioBase64 = await blobToBase64(audioBlob);
      mimeType = audioBlob.type || 'audio/webm';
    } catch (e) {
      console.warn('Could not convert audioBlob to base64', e);
    }
  }

  const res = await fetch('/api/shadowing-evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetText, studentText, audioBase64, mimeType }),
  });

  if (!res.ok) {
    throw new Error('AI evaluation failed');
  }

  return res.json();
}

export function useShadowingSession(sentences: ShadowingSentence[]) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [currentEvaluation, setCurrentEvaluation] = useState<ShadowingEvaluation | null>(null);
  const [isFinished, setIsFinished] = useState(false);

  // Số lần thất bại ở câu hiện tại (để mở khóa hint)
  const [failuresOnCurrent, setFailuresOnCurrent] = useState(0);

  const [retryIndices, setRetryIndices] = useState<number[] | null>(null);
  const [retryPosition, setRetryPosition] = useState(0);

  const [session, setSession] = useState<ShadowingSessionState>({
    scores: [],
    evaluations: [],
    combo: 0,
    maxCombo: 0,
    totalAttempts: 0,
  });

  const isRetryMode = retryIndices !== null;
  const actualIndex = retryIndices ? (retryIndices[retryPosition] ?? 0) : currentIndex;
  const currentSentence = sentences ? sentences[actualIndex] : null;
  const totalSentences = retryIndices ? retryIndices.length : (sentences?.length ?? 0);
  const currentPosition = retryIndices ? retryPosition : currentIndex;
  
  // Dùng ref để giải quyết Race Condition (tránh set state khi đã qua câu khác)
  const evalIdRef = useRef(0);
  const comboRef = useRef(0);

  // Theo rule mới: Luôn luôn ở chế độ Mù (Blind Mode)
  const isBlindMode = true;
  // Hiện hint nếu sai từ 3 lần trở lên
  const showHint = failuresOnCurrent >= 3;

  const handleEvaluation = useCallback(async (studentText: string, targetText: string, audioBlob?: Blob | null, onEvaluationDone?: () => void) => {
    if (!studentText.trim() && (!audioBlob || audioBlob.size === 0)) return;

    setIsEvaluating(true);
    const currentEvalId = ++evalIdRef.current;

    try {
      let evaluation: ShadowingEvaluation;

      // Do luôn luôn Blind Mode, chúng ta sẽ ưu tiên AI, nếu lỗi mạng thì dự phòng bằng Offline WER (chỉ khi có studentText)
      try {
        evaluation = await evaluateWithAI(targetText, studentText, audioBlob);
      } catch {
        if (!studentText.trim()) {
          if (currentEvalId === evalIdRef.current) {
            toast.error('Không thể kết nối AI để chấm âm thanh. Vui lòng thử lại.', { position: 'top-center' });
          }
          return;
        }
        evaluation = evaluateOffline(targetText, studentText);
        if (currentEvalId === evalIdRef.current) {
          toast.error('AI không khả dụng, đánh giá offline.', { position: 'top-center' });
        }
      }

      // Check race condition
      if (currentEvalId !== evalIdRef.current) return;

      setCurrentEvaluation(evaluation);
      if (onEvaluationDone) onEvaluationDone();

      const isPassed = evaluation.score >= 8;
      const nextCombo = isPassed ? comboRef.current + 1 : 0;
      comboRef.current = nextCombo;

      setSession(prev => {
        const newScores = [...prev.scores];
        newScores[actualIndex] = evaluation.score;
        const newEvaluations = [...prev.evaluations];
        newEvaluations[actualIndex] = evaluation;

        const newCombo = isPassed ? prev.combo + 1 : 0;
        const newMaxCombo = Math.max(prev.maxCombo, newCombo);

        return {
          scores: newScores,
          evaluations: newEvaluations,
          combo: newCombo,
          maxCombo: newMaxCombo,
          totalAttempts: prev.totalAttempts + 1,
        };
      });

      if (isPassed) {
        toast.success(`Tuyệt vời! +1 Combo (${nextCombo})`, { position: 'top-center' });
      } else {
        setFailuresOnCurrent(f => {
          const newFailures = f + 1;
          if (newFailures === 3) {
            toast.info('Bạn đã sai 3 lần. Hiển thị gợi ý câu mẫu!', { position: 'top-center' });
          } else {
            toast.error('Chưa chính xác lắm, hãy thử lại!', { position: 'top-center' });
          }
          return newFailures;
        });
      }

    } catch (error) {
      console.error('Evaluation error:', error);
      if (currentEvalId === evalIdRef.current) {
         toast.error('Lỗi đánh giá. Vui lòng thử lại.', { position: 'top-center' });
      }
    } finally {
      if (currentEvalId === evalIdRef.current) {
         setIsEvaluating(false);
      }
    }
  }, [actualIndex]);

  const handleNext = useCallback(() => {
    evalIdRef.current++; // Invalidate pending eval
    setIsEvaluating(false);
    setFailuresOnCurrent(0); // Reset số lần sai cho câu mới
    
    if (retryIndices) {
      if (retryPosition < retryIndices.length - 1) {
        setRetryPosition(prev => prev + 1);
        setCurrentIndex(prev => prev + 1);
      } else {
        setIsFinished(true);
      }
    } else {
      if (currentIndex < (sentences?.length ?? 0) - 1) {
        setCurrentIndex(prev => prev + 1);
      } else {
        setIsFinished(true);
      }
    }
  }, [retryIndices, retryPosition, currentIndex, sentences]);

  const handleRestart = useCallback(() => {
    evalIdRef.current++;
    comboRef.current = 0;
    setIsEvaluating(false);
    
    setCurrentIndex(0);
    setIsFinished(false);
    setRetryIndices(null);
    setRetryPosition(0);
    setFailuresOnCurrent(0);
    setCurrentEvaluation(null);
    setSession({
      scores: [],
      evaluations: [],
      combo: 0,
      maxCombo: 0,
      totalAttempts: 0,
    });
  }, []);

  const handleRetryWeak = useCallback((weakIndices: number[]) => {
    evalIdRef.current++;
    comboRef.current = 0;
    setIsEvaluating(false);
    
    setRetryIndices(weakIndices);
    setRetryPosition(0);
    setCurrentIndex(0);
    setIsFinished(false);
    setFailuresOnCurrent(0);
    setCurrentEvaluation(null);
    setSession(prev => ({ ...prev, combo: 0 }));
  }, []);

  return {
    currentIndex,
    currentSentence,
    isBlindMode,
    isRetryMode,
    showHint,
    failuresOnCurrent,
    totalSentences,
    currentPosition,
    isFinished,
    session,
    isEvaluating,
    currentEvaluation,
    setCurrentEvaluation,
    
    handleEvaluation,
    handleNext,
    handleRestart,
    handleRetryWeak,
  };
}
