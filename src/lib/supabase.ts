import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** True when no Supabase keys are set: the participant flow still runs, but nothing is uploaded. */
export const demoMode = !url || !key;

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (demoMode) throw new Error("Supabase is not configured (demo mode).");
  if (!client) client = createClient(url!, key!, { auth: { persistSession: true } });
  return client;
}

export const supabaseRest = { url, key };
