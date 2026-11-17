import { createClient } from "@/lib/supabase/server";

/**
 * Ensures the currently authenticated user is an admin.
 * Throws an error if the user is not authenticated or not an admin.
 */
export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  // Only trust app_metadata (server-controlled) or profiles table, never user_metadata
  const appRole = user.app_metadata?.role;
  if (appRole === "admin" || appRole === "ADMIN") {
    return user;
  }

  // Fallback to checking profiles table
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin" && profile?.role !== "ADMIN") {
    throw new Error("Forbidden: Admin access required");
  }

  return user;
}
