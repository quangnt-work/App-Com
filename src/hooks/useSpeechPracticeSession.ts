'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import stringSimilarity from 'string-similarity';
import { EvaluationResult } from '@/types/ai-practice';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { speakRussian, prefetchRussian, cancelSpeech } from '@/lib/tts';
import { toast } from 'sonner';

interface UseSpeechPracticeSessionOptions {
  totalItems: number;
  getTargetText: (index: number) => string;
  onCompleteRoute?: string;
}

export function useSpeechPracticeSession({
  totalItems,
  getTargetText,
  onCompleteRoute,
}: UseSpeechPracticeSessionOptions) {
  const router = useRouter();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);

  const {
    isRecording,
    transcript,
    audioBlob,
    startRecording,
    stopRecording,
    resetTranscript,
    isSupported,
  } = useSpeechRecognition('ru-RU');

  const currentTargetText = getTargetText(currentIndex) || '';
  const isLastItem = currentIndex === totalItems - 1;

  const evaluateSpeechLocally = useCallback((studentText: string, targetText: string) => {
    if (!studentText.trim()) return;

    setIsEvaluating(true);

    // Chuẩn hoá chuỗi: xoá dấu câu và đưa về chữ thường
    const normalize = (str: string) => str.toLowerCase().replace(/[.,!?;:"']/g, '').trim();
    const normalizedTarget = normalize(targetText);
    const normalizedStudent = normalize(studentText);

    // Tính độ tương đồng
    const similarity = stringSimilarity.compareTwoStrings(normalizedTarget, normalizedStudent);
    const score = Math.round(similarity * 10); // Thang điểm 10

    let tip = '';
    if (score >= 8) {
      tip = `Rất tốt! Hệ thống nghe thấy: "${studentText}"`;
    } else if (score >= 5) {
      tip = `Khá tốt, nhưng chưa hoàn hảo. Hệ thống nghe thấy: "${studentText}"`;
    } else {
      tip = `Hãy thử lại. Hệ thống nghe thấy: "${studentText}"`;
    }

    setEvaluation({
      score,
      tip,
    });

    setIsEvaluating(false);
  }, []);

  const prevRecordingRef = useRef(false);

  const requestAiAnalysis = useCallback(async () => {
    if (!transcript && !audioBlob) return;
    setIsEvaluating(true);
    try {
      const formData = new FormData();
      if (audioBlob && audioBlob.size > 0) {
        const ext = audioBlob.type.includes('mp4') ? 'mp4' : 'webm';
        formData.append('audio', audioBlob, `recording.${ext}`);
      }
      formData.append('targetText', currentTargetText);
      if (transcript) {
        formData.append('studentText', transcript);
      }

      const res = await fetch('/api/evaluate-speech', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Mã lỗi HTTP: ${res.status}`);
      }

      const data = await res.json();

      let combinedTip = data.feedback || '';
      if (data.stress_guide) {
        combinedTip += ` Trọng âm chuẩn: "${data.stress_guide}".`;
      }
      if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
        combinedTip += ` Lỗi phát âm: ${data.errors.join(', ')}.`;
      }

      setEvaluation({
        score: data.score,
        tip: combinedTip || 'Phát âm rất tốt!',
      });
    } catch (error) {
      console.error(error);
      toast.error(
        `AI không thể chấm điểm. Vui lòng thử lại. (${
          error instanceof Error ? error.message : 'Lỗi không xác định'
        })`
      );
    } finally {
      setIsEvaluating(false);
    }
  }, [transcript, audioBlob, currentTargetText]);

  useEffect(() => {
    return () => {
      cancelSpeech();
    };
  }, []);

  // Prefetch TTS audio for current and next item to make "Nghe mẫu" instant
  useEffect(() => {
    if (currentTargetText) {
      prefetchRussian(currentTargetText, 0.9);
    }
    const nextText = currentIndex + 1 < totalItems ? getTargetText(currentIndex + 1) : '';
    if (nextText) {
      prefetchRussian(nextText, 0.9);
    }
  }, [currentIndex, totalItems, currentTargetText, getTargetText]);

  useEffect(() => {
    const justStopped = prevRecordingRef.current && !isRecording;
    prevRecordingRef.current = isRecording;

    if (!justStopped || isEvaluating) return;

    if (transcript.trim()) {
      evaluateSpeechLocally(transcript, currentTargetText);
    } else if (audioBlob && audioBlob.size > 0) {
      requestAiAnalysis();
    }
  }, [isRecording, isEvaluating, transcript, audioBlob, currentTargetText, evaluateSpeechLocally, requestAiAnalysis]);

  const toggleRecording = useCallback(() => {
    if (!isSupported) {
      toast.error('Trình duyệt của bạn không hỗ trợ ghi âm. Vui lòng dùng Chrome/Edge/Safari.');
      return;
    }

    if (isRecording) {
      stopRecording();
    } else {
      cancelSpeech();
      resetTranscript();
      setEvaluation(null);
      startRecording();
    }
  }, [isSupported, isRecording, stopRecording, resetTranscript, startRecording]);

  const handleNext = useCallback(() => {
    cancelSpeech();
    if (isLastItem) {
      if (onCompleteRoute) {
        router.replace(onCompleteRoute);
      }
    } else {
      setCurrentIndex((prev) => prev + 1);
      setEvaluation(null);
      resetTranscript();
    }
  }, [isLastItem, onCompleteRoute, router, resetTranscript]);

  const playExample = useCallback(
    (textToSpeak?: string) => {
      const text = textToSpeak ?? currentTargetText;
      if (!text) return;
      let toastId: string | number | undefined;
      void speakRussian(text, 0.9, {
        onLoadingStart: () => {
          toastId = toast.loading('Đang tải giọng mẫu...');
        },
        onPlayStart: () => {
          if (toastId !== undefined) toast.dismiss(toastId);
        },
        onError: () => {
          if (toastId !== undefined) {
            toast.error('Không thể phát giọng đọc mẫu.', { id: toastId });
          } else {
            toast.error('Không thể phát giọng đọc mẫu.');
          }
        },
      });
    },
    [currentTargetText]
  );

  return {
    currentIndex,
    setCurrentIndex,
    isLastItem,
    isEvaluating,
    evaluation,
    isRecording,
    transcript,
    toggleRecording,
    requestAiAnalysis,
    handleNext,
    playExample,
  };
}
