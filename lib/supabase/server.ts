import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export function hasSupabaseConfig() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase is not configured. Copy .env.example to .env.local and set the project URL and anon key.");

  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, {
        ...options,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      })),
    },
  });
}

export async function requireUser() {
  if (!hasSupabaseConfig()) {
    return { response: NextResponse.json({ error: "Authentication services are not configured." }, { status: 503 }) } as const;
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) } as const;
  }
  return { supabase, user: data.user } as const;
}

export async function requireHost() {
  const auth = await requireUser();
  if ("response" in auth) return auth;
  const { data, error } = await auth.supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (error) {
    return { response: NextResponse.json({ error: "Could not verify account permissions." }, { status: 500 }) } as const;
  }
  if (data?.role !== "host") {
    return { response: NextResponse.json({ error: "Host access required." }, { status: 403 }) } as const;
  }
  return auth;
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
