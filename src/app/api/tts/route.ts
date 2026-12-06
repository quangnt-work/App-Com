import { NextResponse } from 'next/server';
import { EdgeTTS } from 'node-edge-tts';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { z } from 'zod';
import { rateLimit } from "@/lib/rate-limit";

const ttsRateLimit = rateLimit(50, 60000); // 50 req / 1 min

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1, 'Missing text parameter').max(500, 'Text too long'),
  voice: z.string().regex(/^[a-zA-Z0-9-]+$/).optional().default('ru-RU-DmitryNeural'),
  rate: z.string().regex(/^(default|[+-]?\d{1,3}%)$/).optional().default('default'),
  pitch: z.string().regex(/^(default|[+-]?\d{1,3}(Hz|%))$/).optional().default('default'),
});

function splitTextForGoogleTTS(text: string, maxLen = 180): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text.trim();
  while (remaining.length > maxLen) {
    let sliceEnd = remaining.lastIndexOf(' ', maxLen);
    if (sliceEnd <= 0) sliceEnd = maxLen;
    chunks.push(remaining.slice(0, sliceEnd).trim());
    remaining = remaining.slice(sliceEnd).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function synthesizeWithEdgeTTS(
  text: string,
  voice: string,
  rate: string,
  pitch: string
): Promise<Buffer> {
  const tts = new EdgeTTS({
    voice,
    lang: 'ru-RU',
    rate,
    pitch,
    outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
  });

  const tmpPath = path.join(
    os.tmpdir(),
    `tts-${Date.now()}-${Math.random().toString(36).substring(7)}.mp3`
  );

  try {
    await tts.ttsPromise(text, tmpPath);
    return await fs.promises.readFile(tmpPath);
  } finally {
    try {
      await fs.promises.unlink(tmpPath);
    } catch {
      // ignore if not exists
    }
  }
}

async function synthesizeWithGoogleTTS(text: string): Promise<Buffer> {
  const chunks = splitTextForGoogleTTS(text, 180);
  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=ru&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new Error(`Google TTS HTTP ${res.status}`);
      }
      return Buffer.from(await res.arrayBuffer());
    })
  );
  return Buffer.concat(buffers);
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = TtsRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid TTS parameters';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { text, voice, rate, pitch } = parsed.data;

    const ip = req.headers.get("x-forwarded-for") || "unknown";
    const { success } = ttsRateLimit(ip);
    if (!success) {
      return NextResponse.json({ error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' }, { status: 429 });
    }

    let audioBuffer: Buffer;
    let provider: 'edge' | 'google' = 'edge';

    try {
      audioBuffer = await synthesizeWithEdgeTTS(text, voice, rate, pitch);
    } catch (edgeErr) {
      console.warn('Edge TTS failed, falling back to Google TTS:', edgeErr);
      provider = 'google';
      audioBuffer = await synthesizeWithGoogleTTS(text);
    }

    return new NextResponse(audioBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-TTS-Provider': provider,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    console.error('TTS Error:', error);
    return NextResponse.json({ error: 'Lỗi tạo âm thanh.' }, { status: 502 });
  }
}
