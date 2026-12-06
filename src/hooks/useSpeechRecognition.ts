import { useState, useEffect, useCallback, useRef } from 'react';

interface SpeechRecognitionHook {
  isRecording: boolean;
  transcript: string;
  interimTranscript: string;
  audioBlob: Blob | null;
  audioUrl: string | null;
  mediaStream: MediaStream | null;
  startRecording: () => void;
  stopRecording: () => void;
  resetTranscript: () => void;
  isSupported: boolean;
  error: string | null;
}

function getSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export function useSpeechRecognition(lang: string = 'ru-RU'): SpeechRecognitionHook {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const isStartingRef = useRef(false);
  const isRecordingRef = useRef(false);
  const mediaRecorderDoneRef = useRef(true);
  const recognitionDoneRef = useRef(true);

  const finalizeIfBothDone = useCallback(() => {
    if (mediaRecorderDoneRef.current && recognitionDoneRef.current) {
      isRecordingRef.current = false;
      isStartingRef.current = false;
      setIsRecording(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hasMediaRecorder =
        typeof navigator !== 'undefined' &&
        !!navigator.mediaDevices?.getUserMedia &&
        typeof MediaRecorder !== 'undefined';
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionConstructor;
        webkitSpeechRecognition?: SpeechRecognitionConstructor;
      };
      const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;

      if (!hasMediaRecorder && !SpeechRecognition) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setIsSupported(false);
        return;
      }

      if (!SpeechRecognition) {
        recognitionRef.current = null;
        return;
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = lang;

      recognition.onstart = () => {
        recognitionDoneRef.current = false;
      };

      recognition.onresult = (event: SpeechRecognitionResultEvent) => {
        let final = '';
        let interim = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        if (final) {
          setTranscript((prev) => (prev ? prev + ' ' + final : final));
        }
        setInterimTranscript(interim);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        console.warn('Speech recognition error:', event.error);
        if (event.error === 'not-allowed' || event.error === 'audio-capture') {
          setError(`Lỗi ghi âm: ${event.error}`);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          } else {
            mediaRecorderDoneRef.current = true;
          }
          recognitionDoneRef.current = true;
          finalizeIfBothDone();
        }
        // Các lỗi khác của STT (vd: network) không chặn MediaRecorder tiếp tục thu audio
      };

      recognition.onend = () => {
        recognitionDoneRef.current = true;
        // Nếu SpeechRecognition tự dừng trong khi MediaRecorder vẫn đang thu, dừng đồng bộ MediaRecorder
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            mediaRecorderDoneRef.current = true;
          }
        }
        finalizeIfBothDone();
      };

      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, [lang, finalizeIfBothDone]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError('Trình duyệt của bạn không hỗ trợ ghi âm.');
      return;
    }

    if (isStartingRef.current || isRecordingRef.current) return;
    isStartingRef.current = true;

    setTranscript('');
    setInterimTranscript('');
    setAudioBlob(null);
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      setAudioUrl(null);
    }
    setError(null);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setMediaStream(stream);

      const preferredMime = getSupportedMimeType();
      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: 48000, // 48 kbps keeps full speech clarity while cutting upload size ~3x
        ...(preferredMime ? { mimeType: preferredMime } : {}),
      };
      const mediaRecorder = new MediaRecorder(stream, recorderOptions);
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorderDoneRef.current = false;
      recognitionDoneRef.current = !recognitionRef.current;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const actualMime = mediaRecorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        setAudioBlob(blob);
        setAudioUrl(url);

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        setMediaStream(null);

        mediaRecorderDoneRef.current = true;
        finalizeIfBothDone();
      };

      mediaRecorder.start();
      isRecordingRef.current = true;
      isStartingRef.current = false;
      setIsRecording(true);

      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
        } catch (sttErr) {
          console.warn('SpeechRecognition start failed, continuing with audio-only:', sttErr);
          recognitionDoneRef.current = true;
        }
      }
    } catch (err) {
      console.error('Could not start recording', err);
      setError('Không thể truy cập Microphone.');
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setMediaStream(null);
      mediaRecorderDoneRef.current = true;
      recognitionDoneRef.current = true;
      isRecordingRef.current = false;
      isStartingRef.current = false;
      setIsRecording(false);
    }
  }, [isSupported, finalizeIfBothDone]);

  const stopRecording = useCallback(() => {
    if (!isSupported) return;
    try {
      if (recognitionRef.current && !recognitionDoneRef.current) {
        recognitionRef.current.stop();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      } else {
        mediaRecorderDoneRef.current = true;
        finalizeIfBothDone();
      }
    } catch (err) {
      console.error('Could not stop recording', err);
      mediaRecorderDoneRef.current = true;
      recognitionDoneRef.current = true;
      finalizeIfBothDone();
    }
  }, [isSupported, finalizeIfBothDone]);

  const resetTranscript = useCallback(() => {
    setTranscript('');
    setInterimTranscript('');
    setAudioBlob(null);
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      setAudioUrl(null);
    }
  }, []);

  return {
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
    error,
  };
}
