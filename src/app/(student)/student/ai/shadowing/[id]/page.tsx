'use client';

import React, { useState, useEffect, useCallback, use, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Mic, Volume2, Square, ArrowRight, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import shadowingData from '@/data/shadowing.json';

import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { useShadowingSession } from '@/hooks/useShadowingSession';
import { SpeedControl } from '@/components/student/ai/shadowing/SpeedControl';
import { WordHighlight } from '@/components/student/ai/shadowing/WordHighlight';
import { ShadowingResult } from '@/components/student/ai/shadowing/ShadowingResult';
import { AudioVisualizer } from '@/components/student/ai/shadowing/AudioVisualizer';

import type { SpeechSpeed, ShadowingSentence } from '@/types/shadowing';
import { SPEED_CONFIG } from '@/types/shadowing';

export default function ShadowingRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const topicId = resolvedParams.id;
  
  const [topic, setTopic] = useState<any>(null);
  const [sentences, setSentences] = useState<ShadowingSentence[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Fetch Topic và Sentences từ DB (hoặc JSON fallback)
  useEffect(() => {
    async function loadData() {
      try {
        const supabase = createClient();
        
        // 1. Thử fetch Topic từ DB
        const { data: topicData, error: topicError } = await supabase
          .from('shadowing_topics')
          .select('*')
          .eq('id', topicId)
          .single();
          
        if (!topicError && topicData) {
          setTopic(topicData);
          
          const { data: sentencesData, error: sentencesError } = await supabase
            .from('shadowing_sentences')
            .select('*')
            .eq('topic_id', topicId)
            .order('order_index', { ascending: true });
            
          if (sentencesError) throw sentencesError;
          setSentences(sentencesData as unknown as ShadowingSentence[]);
        } else {
          // Fallback: Tìm trong JSON
          const jsonTopic = shadowingData.find(t => t.id === topicId);
          if (jsonTopic) {
             setTopic(jsonTopic);
             setSentences(jsonTopic.sentences as ShadowingSentence[]);
          } else {
             throw new Error("Không tìm thấy chủ đề trong cả DB và JSON.");
          }
        }
      } catch (err) {
        console.error(err);
        toast.error('Không tìm thấy bài học này.');
        router.replace('/student/ai/shadowing');
      } finally {
        setIsLoading(false);
      }
    }
    
    if (topicId) {
      loadData();
    }
  }, [topicId, router]);

  const {
    currentIndex,
    currentSentence,
    isBlindMode,
    totalSentences,
    currentPosition,
    isFinished,
    session,
    isEvaluating,
    currentEvaluation,
    setCurrentEvaluation,
    showHint,
    failuresOnCurrent,
    handleEvaluation,
    handleNext,
    handleRestart,
    handleRetryWeak,
  } = useShadowingSession(sentences);

  const [speed, setSpeed] = useState<SpeechSpeed>('normal');

  // Speech recognition
  const {
    isRecording,
    transcript,
    interimTranscript,
    audioBlob,
    audioUrl,
    mediaStream,
    startRecording,
    stopRecording,
    resetTranscript,
    isSupported,
  } = useSpeechRecognition('ru-RU');

  // Removed old redirect effect, covered by loadData

  const audioCache = useRef<Map<string, string>>(new Map());

  // Cleanup speech synthesis and Blob URLs on unmount
  useEffect(() => {
    return () => {
      window.speechSynthesis.cancel();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      // Cleanup cached blobs
      audioCache.current.forEach(url => URL.revokeObjectURL(url));
      audioCache.current.clear();
    };
  }, []);

  const playAudio = useCallback(async (text: string, dbAudioUrl?: string, isPrefetch = false) => {
    const rateNumber = SPEED_CONFIG[speed].rate;
    const cacheKey = `${text}-${rateNumber}`;

    // Nếu không phải prefetch, dừng âm đang phát
    if (!isPrefetch && audioRef.current) {
      audioRef.current.pause();
    }
    
    let finalUrl = dbAudioUrl;

    if (!finalUrl) {
      if (audioCache.current.has(cacheKey)) {
        finalUrl = audioCache.current.get(cacheKey);
      } else {
        let toastId;
        if (!isPrefetch) {
           toastId = toast.loading('Đang tải giọng chuẩn...');
        }
        try {
          const edgeRate = rateNumber >= 1 
             ? `+${Math.round((rateNumber - 1) * 100)}%` 
             : `${Math.round((rateNumber - 1) * 100)}%`;
             
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, rate: edgeRate, voice: 'ru-RU-DmitryNeural' })
          });
          
          if (!res.ok) throw new Error('TTS failed');
          
          const blob = await res.blob();
          finalUrl = URL.createObjectURL(blob);
          audioCache.current.set(cacheKey, finalUrl);

          if (!isPrefetch && toastId) toast.success('Đang phát âm thanh 🔊', { id: toastId });
        } catch (error) {
          if (!isPrefetch && toastId) toast.error('Lỗi tải giọng đọc mẫu', { id: toastId });
          return;
        }
      }
    }

    if (!isPrefetch && finalUrl) {
      try {
        const audio = new Audio(finalUrl);
        // Only set playbackRate if it's dbAudioUrl (since EdgeTTS already applied rate)
        if (dbAudioUrl) audio.playbackRate = rateNumber;
        audioRef.current = audio;
        await audio.play();
      } catch (e) {
        console.error(e);
      }
    }
  }, [speed]);

  // Reset state when moving to a new sentence and Auto-play
  useEffect(() => {
    setCurrentEvaluation(null);
    resetTranscript();

    // Auto-play audio for new sentence
    const timer = setTimeout(() => {
      if (currentSentence) {
        playAudio(currentSentence.ru, (currentSentence as ShadowingSentence & { audio_url?: string }).audio_url);

        // PREFETCH NEXT SENTENCE
        const nextIndex = currentPosition + 1;
        if (nextIndex < totalSentences && sentences[nextIndex]) {
          const nextSentence = sentences[nextIndex];
          if (!(nextSentence as any).audio_url) {
            playAudio(nextSentence.ru, undefined, true);
          }
        }
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [currentIndex, currentSentence, playAudio, resetTranscript, setCurrentEvaluation, currentPosition, totalSentences, sentences]);

  // Evaluate when recording stops and we have a transcript or audio
  useEffect(() => {
    const fullTranscript = (transcript + ' ' + interimTranscript).trim();
    if (!isRecording && (fullTranscript || audioBlob) && currentSentence && !currentEvaluation) {
      handleEvaluation(fullTranscript, currentSentence.ru, audioBlob);
    }
  }, [isRecording, transcript, interimTranscript, audioBlob, currentSentence, currentEvaluation, handleEvaluation]);

  const hasSavedHistory = useRef(false);
  useEffect(() => {
    async function saveHistory() {
      if (!isFinished || hasSavedHistory.current || !topic) return;
      hasSavedHistory.current = true;
      try {
        const supabase = createClient();
        const { data: { session: authSession } } = await supabase.auth.getSession();
        if (!authSession?.user) return;
        
        const validScores = session.scores.filter(s => s !== undefined && s !== null);
        const totalScore = validScores.reduce((acc, curr) => acc + curr, 0);
        const avgScore = validScores.length > 0 ? (totalScore / validScores.length) * 10 : 0; // Convert 10 scale to 100 scale

        const { error } = await supabase.from('shadowing_history').insert({
          user_id: authSession.user.id,
          topic_id: topic.id,
          topic_title: topic.title,
          score: Math.round(avgScore),
          total_sentences: totalSentences,
          completed_sentences: validScores.length
        });

        if (error) {
          console.error("Lỗi Supabase khi lưu lịch sử Shadowing:", error);
          toast.error("Không thể lưu lịch sử học tập. Có lỗi kết nối CSDL.");
        }
      } catch (err) {
        console.error("Lỗi catch khi lưu lịch sử Shadowing:", err);
        toast.error("Không thể lưu lịch sử học tập.");
      }
    }
    
    if (isFinished) {
      saveHistory();
    } else {
      hasSavedHistory.current = false;
    }
  }, [isFinished, topic, session.scores, totalSentences]);


  const toggleRecording = useCallback(() => {
    if (!isSupported) {
      toast.error('Trình duyệt không hỗ trợ nhận diện giọng nói. Hãy dùng Chrome.');
      return;
    }
    if (isRecording) {
      stopRecording();
    } else {
      setCurrentEvaluation(null);
      resetTranscript();
      startRecording();
    }
  }, [isSupported, isRecording, stopRecording, resetTranscript, startRecording, setCurrentEvaluation]);

  // Render Guards
  if (isLoading) {
    return (
      <div className="w-full flex items-center justify-center font-sans py-10">
        <div className="flex flex-col items-center gap-4 text-slate-500">
          <Loader2 size={40} className="animate-spin text-indigo-600" />
          <p className="font-medium">Đang tải bài học...</p>
        </div>
      </div>
    );
  }
  
  if (!topic || !currentSentence) return null;

  // Finished State
  if (isFinished) {
    return (
      <div className="flex flex-col font-sans flex-1">
        <main className="flex-1 container mx-auto px-4 py-4 max-w-4xl">
          <ShadowingResult
            topicTitle={topic.title}
            evaluations={session.evaluations}
            maxCombo={session.maxCombo}
            totalAttempts={session.totalAttempts}
            onRestart={handleRestart}
            onRetryWeak={handleRetryWeak}
          />
        </main>
      </div>
    );
  }

  // Practice UI
  return (
    <div className="flex flex-col font-sans flex-1">
      <main className="flex-1 container mx-auto px-4 py-4 max-w-4xl">

        {/* Top Bar: Combo + Progress + Speed */}
        <div className="flex items-center justify-between mb-8 flex-wrap gap-3">
          <div className="flex gap-3">
            <div className="bg-amber-50 text-amber-700 border border-amber-200/60 font-bold px-4 py-2 rounded-xl">
              🔥 Combo: {session.combo}
            </div>
            <div className="bg-indigo-50 text-indigo-700 border border-indigo-200/60 font-bold px-4 py-2 rounded-xl">
              Câu {currentPosition + 1} / {totalSentences}
            </div>
          </div>
          <SpeedControl currentSpeed={speed} onSpeedChange={setSpeed} />
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-3xl p-8 md:p-12 shadow-xl shadow-indigo-500/5 border border-slate-200/80 text-center relative overflow-hidden">

          {/* Blind Mode Badge */}
          {!showHint && !currentEvaluation && (
            <div className="absolute top-4 right-4 text-xs font-bold bg-rose-50 text-rose-600 border border-rose-200/60 px-3 py-1 rounded-full flex items-center gap-1">
              <EyeOff size={14} /> BLIND MODE
            </div>
          )}

          {/* Sentence Display */}
          <div className="mb-10 min-h-[160px] flex flex-col items-center justify-center">
            {showHint || currentEvaluation ? (
              <div className="animate-in fade-in zoom-in duration-300">
                <h2 className="text-4xl md:text-5xl font-extrabold text-slate-800 mb-6 tracking-tight">
                  {currentSentence.ru}
                </h2>
                <p className="text-xl text-indigo-600 font-medium">
                  {currentSentence.vi}
                </p>
              </div>
            ) : (
              <div className="animate-in fade-in duration-300">
                <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 border-4 border-dashed border-slate-300">
                  <EyeOff size={40} className="text-slate-400" />
                </div>
                <p className="text-slate-500 font-medium">Lắng nghe Audio và lặp lại nhé.</p>
                {failuresOnCurrent > 0 && (
                  <p className="text-amber-600 text-sm mt-2 font-medium">
                    Bạn đã thử {failuresOnCurrent}/3 lần.
                  </p>
                )}
              </div>
            )}
          </div>
          
          {/* Audio Visualizer */}
          <AudioVisualizer isRecording={isRecording} stream={mediaStream} />

          {/* Control Buttons */}
          <div className="flex justify-center gap-4 mb-10">
            <button
              aria-label="Nghe câu mẫu"
              onClick={() => playAudio(currentSentence.ru, (currentSentence as ShadowingSentence & { audio_url?: string }).audio_url)}
              className="w-16 h-16 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center hover:bg-indigo-100 hover:text-indigo-700 transition-colors"
              title={`Nghe lại (${SPEED_CONFIG[speed].label})`}
            >
              <Volume2 size={28} />
            </button>

            <button
              aria-label={isEvaluating ? 'Đang chấm...' : isRecording ? 'Dừng ghi âm' : 'Bắt đầu ghi âm'}
              onClick={toggleRecording}
              disabled={isEvaluating}
              className={`w-20 h-20 rounded-full flex items-center justify-center transition-all
                ${isEvaluating
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  : isRecording
                    ? 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.5)] animate-pulse'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-500/25'
                }`}
              title={isEvaluating ? 'Đang chấm...' : isRecording ? 'Dừng ghi âm' : 'Bấm để đọc'}
            >
              {isEvaluating ? (
                <Loader2 size={28} className="animate-spin" />
              ) : isRecording ? (
                <Square size={28} fill="currentColor" />
              ) : (
                <Mic size={32} />
              )}
            </button>
          </div>

          {/* Evaluation Result */}
          {currentEvaluation && (
            <div className="p-6 bg-slate-50 border border-slate-200/70 rounded-2xl mb-8 animate-in slide-in-from-bottom-4">
              {/* Source badge */}
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm text-slate-500">Hệ thống nghe được:</div>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                  currentEvaluation.evaluated_by === 'ai'
                    ? 'bg-purple-100 text-purple-700 border border-purple-200/60'
                    : 'bg-slate-200 text-slate-700 border border-slate-300/60'
                }`}>
                  {currentEvaluation.evaluated_by === 'ai' ? '🤖 AI' : '📊 WER Offline'}
                </span>
              </div>

              <div className="text-xl font-medium text-slate-800 mb-4">
                &ldquo;{currentEvaluation.transcript}&rdquo;
              </div>

              {/* Stress guide if present */}
              {currentEvaluation.stress_guide && (
                <div className="mb-4 p-2.5 bg-amber-50/80 rounded-xl border border-amber-200/60 text-center">
                  <div className="text-xs text-amber-600 font-semibold mb-0.5">Trọng âm chuẩn câu mẫu:</div>
                  <div className="text-lg font-bold text-amber-900 tracking-wide">
                    {currentEvaluation.stress_guide}
                  </div>
                </div>
              )}

              {/* Word Highlight */}
              {currentEvaluation.word_analysis.length > 0 && (
                <div className="mb-4">
                  <WordHighlight words={currentEvaluation.word_analysis} />
                </div>
              )}

              {/* Score */}
              <div className={`text-2xl font-bold mb-2 ${
                currentEvaluation.score >= 8 ? 'text-emerald-600' : 'text-rose-500'
              }`}>
                Điểm: {currentEvaluation.score}/10
              </div>

              {/* Feedback */}
              <p className="text-slate-600 text-sm mb-4">{currentEvaluation.feedback}</p>

              {/* Playback of User's voice */}
              {audioUrl && (
                <div className="mt-4 p-4 bg-white rounded-xl border border-slate-200/80 shadow-sm flex flex-col items-center">
                  <div className="text-sm font-bold text-slate-600 mb-2">🎧 Nghe lại giọng bạn</div>
                  <audio src={audioUrl} controls className="h-10 w-full max-w-[300px]" />
                </div>
              )}

              {/* Pronunciation Tips (AI only) */}
              {currentEvaluation.pronunciation_tips && (
                <div className="mt-4 p-3 bg-indigo-50/80 rounded-xl border border-indigo-100">
                  <p className="text-indigo-800 text-sm">
                    <span className="font-bold">💡 Mẹo phát âm:</span> {currentEvaluation.pronunciation_tips}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Next Button */}
          <button
            aria-label="Câu tiếp theo"
            onClick={handleNext}
            disabled={isRecording || isEvaluating}
            className="mx-auto flex items-center gap-2 bg-indigo-600 text-white px-8 py-4 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-500/20 hover:shadow-lg hover:shadow-indigo-500/30 disabled:opacity-50"
          >
            {currentPosition === totalSentences - 1 ? 'Hoàn thành' : 'Câu tiếp theo'}
            <ArrowRight size={20} />
          </button>
        </div>
      </main>
    </div>
  );
}
