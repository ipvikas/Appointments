import { redirect } from "next/navigation";
import Home from "./dashboard";
import { createSupabaseServerClient, hasSupabaseConfig } from "@/lib/supabase/server";

export default async function Page() {
  if (!hasSupabaseConfig()) return <Home />;

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw new Error("Could not verify account permissions.");
  if (profile?.role === "attendee") redirect("/portal");
  if (!profile || profile.role !== "host") redirect("/login");

  return <Home demoMode={false} />;
}
