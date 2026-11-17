'use client';

import React, { useCallback, useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  isRecording: boolean;
  stream?: MediaStream | null;
}

export function AudioVisualizer({ isRecording, stream }: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>(0);
  const ownStreamRef = useRef<MediaStream | null>(null);

  const visualize = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      animationFrameRef.current = requestAnimationFrame(draw);

      analyser.getByteTimeDomainData(dataArray);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();

      const sliceWidth = (canvas.width * 1.0) / bufferLength;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * canvas.height) / 2;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }

        x += sliceWidth;
      }

      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
    };

    draw();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const drawFlatLine = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.beginPath();
      ctx.moveTo(0, canvas.height / 2);
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.3)';
      ctx.stroke();
    };

    if (isRecording) {
      const initAudio = async () => {
        try {
          let activeStream = stream;
          if (activeStream === undefined) {
            const fetched = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (cancelled) {
              fetched.getTracks().forEach((track) => track.stop());
              return;
            }
            ownStreamRef.current = fetched;
            activeStream = fetched;
          }

          if (!activeStream || cancelled) return;

          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const audioCtx = new AudioCtx();
          audioContextRef.current = audioCtx;

          const source = audioCtx.createMediaStreamSource(activeStream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;

          source.connect(analyser);
          analyserRef.current = analyser;

          visualize();
        } catch (err) {
          console.error("Lỗi khi khởi tạo AudioVisualizer:", err);
        }
      };
      initAudio();
    } else {
      drawFlatLine();
    }

    return () => {
      cancelled = true;
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (ownStreamRef.current) {
        ownStreamRef.current.getTracks().forEach((track) => track.stop());
        ownStreamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    };
  }, [isRecording, stream, visualize]);

  return (
    <div className="w-full h-12 flex items-center justify-center mb-4 transition-opacity duration-300">
      <canvas 
        ref={canvasRef} 
        width="200" 
        height="40" 
        className={`rounded-xl ${isRecording ? 'opacity-100' : 'opacity-40'}`}
      />
    </div>
  );
}
