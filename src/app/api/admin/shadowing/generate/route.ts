import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { generateContentWithFallback, parseAIResponse } from "@/lib/gemini";
import { EdgeTTS } from "node-edge-tts";
import os from "os";
import fs from "fs";
import path from "path";
import { z } from "zod";

const GenerateSchema = z.object({
  topicName: z.string(),
  description: z.string().optional(),
  level: z.enum(["A1", "A2", "B1", "B2", "C1"]),
});

export async function POST(request: Request) {
  try {
    // 1. Auth & Admin check
    try {
      await requireAdmin();
    } catch (authErr) {
      const msg = authErr instanceof Error ? authErr.message : "Unauthorized";
      const status = msg.startsWith("Forbidden") ? 403 : 401;
      return NextResponse.json({ error: msg }, { status });
    }
    const supabase = await createClient();

    const body = await request.json();
    const parsed = GenerateSchema.parse(body);
    const { topicName, description, level } = parsed;

    // 2. Call Gemini to generate the script
    let expectedSentences = 30;
    if (level === "B1") expectedSentences = 25;
    else if (level === "B2") expectedSentences = 22;
    else if (level === "C1") expectedSentences = 15;

    const prompt = `Bạn là một chuyên gia ngôn ngữ học tiếng Nga. Hãy tạo một kịch bản giao tiếp Shadowing theo chủ đề: "${topicName}" ở trình độ ${level}.
Quy tắc cực kỳ nghiêm ngặt:

1. Về số lượng câu dựa trên trình độ:
   - Cần sinh đúng ${expectedSentences} câu.

2. Về độ dài và độ khó của câu (Tăng dần mức độ):
   - Không sinh các câu quá ngắn (như "Да", "Нет", "Привет"). Mỗi câu phải đủ ngữ cảnh để luyện ngữ điệu.
   - A1/A2: 5-8 từ/câu. Từ vựng thông dụng.
   - B1: 8-12 từ/câu. Có mệnh đề phụ.
   - B2: 12-18 từ/câu. Thành ngữ, từ vựng chuyên ngành, cấu trúc phức tạp.
   - C1: 15-25 từ/câu. Ngôn ngữ học thuật, nói lóng, ẩn dụ, câu ghép lồng nhau.

Trả về kết quả 100% dưới định dạng JSON array: 
[ { "ru": "Câu tiếng Nga", "vi": "Nghĩa tiếng Việt" } ]`;

    const response = await generateContentWithFallback(
      {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          temperature: 0.7, // Sáng tạo hơn một chút
        },
      },
      "gemini-3.8-flash"
    );

    const sentences: Array<{ ru: string; vi: string }> = parseAIResponse(response.text);

    if (!Array.isArray(sentences) || sentences.length === 0) {
      throw new Error("AI trả về dữ liệu không hợp lệ.");
    }

    // 3. Khởi tạo Topic trong DB
    const { data: topicData, error: topicError } = await supabase
      .from("shadowing_topics")
      .insert({
        title: topicName,
        description: description || `Luyện tập Shadowing chủ đề ${topicName}`,
        level: level,
      })
      .select()
      .single();

    if (topicError) throw topicError;

    const topicId = topicData.id;
    const tts = new EdgeTTS({ voice: "ru-RU-DmitryNeural", lang: "ru-RU" });

    // 4. Sinh Audio và Upload song song theo lô (batch = 4) để tăng tốc ~4x mà không quá tải EdgeTTS
    const BATCH_SIZE = 4;
    const sentencePayloads: Array<{
      topic_id: string;
      order_index: number;
      ru: string;
      vi: string;
      audio_url: string;
    }> = [];

    for (let start = 0; start < sentences.length; start += BATCH_SIZE) {
      const batch = sentences.slice(start, start + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async (sentence, offset) => {
          const i = start + offset;
          const tmpPath = path.join(os.tmpdir(), `tts-admin-${Date.now()}-${i}.mp3`);
          try {
            await tts.ttsPromise(sentence.ru, tmpPath);
            const audioBuffer = await fs.promises.readFile(tmpPath);
            const fileName = `${topicId}/${i + 1}-${Date.now()}.mp3`;

            const { error: uploadError } = await supabase.storage
              .from("shadowing_audio")
              .upload(fileName, audioBuffer, {
                contentType: "audio/mpeg",
                upsert: false,
              });

            if (uploadError) throw uploadError;

            const { data: publicUrlData } = supabase.storage
              .from("shadowing_audio")
              .getPublicUrl(fileName);

            return {
              topic_id: topicId,
              order_index: i + 1,
              ru: sentence.ru,
              vi: sentence.vi,
              audio_url: publicUrlData.publicUrl,
            };
          } catch (err) {
            console.error(`Lỗi ở câu ${i + 1}:`, err);
            return null;
          } finally {
            if (fs.existsSync(tmpPath)) {
              await fs.promises.unlink(tmpPath).catch(() => {});
            }
          }
        })
      );

      for (const item of batchResults) {
        if (item) sentencePayloads.push(item);
      }
    }

    let generatedSentences: unknown[] = [];
    if (sentencePayloads.length > 0) {
      const { data: insertedSentences, error: sentenceError } = await supabase
        .from("shadowing_sentences")
        .insert(sentencePayloads)
        .select();

      if (sentenceError) throw sentenceError;
      generatedSentences = insertedSentences ?? [];
    }

    return NextResponse.json({
      success: true,
      topic: topicData,
      sentences: generatedSentences,
      message: `Đã sinh thành công ${generatedSentences.length}/${sentences.length} câu.`,
    });

  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Lỗi hệ thống khi sinh kịch bản.";
    console.error("Admin Generate Error:", error);
    return NextResponse.json(
      { error: msg },
      { status: 500 }
    );
  }
}
