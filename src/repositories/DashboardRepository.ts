import { createClient } from "@/lib/supabase/server";

export const DashboardRepository = {
  async getStats() {
    const supabase = await createClient();

    // Fast-path: 1 DB round-trip via Postgres RPC if deployed
    const { data: rpcStats, error: rpcError } = await (
      supabase as unknown as {
        rpc: (fn: string) => Promise<{ data: Record<string, number> | null; error: unknown }>;
      }
    ).rpc("get_admin_dashboard_stats");

    if (!rpcError && rpcStats && typeof rpcStats === "object") {
      return {
        totalStudents: rpcStats.totalStudents || 0,
        totalGrammars: rpcStats.totalGrammars || 0,
        totalDocuments: rpcStats.totalDocuments || 0,
        totalExams: rpcStats.totalExams || 0,
        totalPractice: rpcStats.totalPractice || 0,
        grammarFileCount: rpcStats.grammarFileCount || 0,
        audioCount: rpcStats.audioCount || 0,
        videoCount: rpcStats.videoCount || 0,
        examMixedCount: rpcStats.examMixedCount || 0,
        examGrammarCount: rpcStats.examGrammarCount || 0,
        examReadingCount: rpcStats.examReadingCount || 0,
        examListeningCount: rpcStats.examListeningCount || 0,
      };
    }

    // Fallback: Reduced from 12 queries to 5 queries by aggregating type counts in memory
    const [
      { count: studentCount },
      { count: docCount },
      { count: practiceCount },
      { data: grammarRows },
      { data: examRows },
    ] = await Promise.all([
      supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "student"),
      supabase.from("documents").select("*", { count: "exact", head: true }),
      supabase.from("practice_exercises").select("*", { count: "exact", head: true }),
      supabase.from("grammars").select("type"),
      supabase.from("exams").select("exam_type"),
    ]);

    const grammars = grammarRows ?? [];
    const exams = examRows ?? [];

    return {
      totalStudents: studentCount || 0,
      totalGrammars: grammars.length,
      totalDocuments: docCount || 0,
      totalExams: exams.length,
      totalPractice: practiceCount || 0,
      grammarFileCount: grammars.filter((g) => g.type === "file").length,
      audioCount: grammars.filter((g) => g.type === "audio").length,
      videoCount: grammars.filter((g) => g.type === "video").length,
      examMixedCount: exams.filter((e) => e.exam_type === "mixed").length,
      examGrammarCount: exams.filter((e) => e.exam_type === "grammar").length,
      examReadingCount: exams.filter((e) => e.exam_type === "reading").length,
      examListeningCount: exams.filter((e) => e.exam_type === "listening").length,
    };
  },
};
