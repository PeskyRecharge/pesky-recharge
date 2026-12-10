import { loadScript } from "./loadScript.js";

const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
let clientPromise;

export function getSupabaseClient() {
  if (!clientPromise) {
    clientPromise = loadScript(
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
      () => Boolean(window.supabase?.createClient),
    )
      .then(() => {
        if (!window.supabase?.createClient) throw new Error("Supabase could not be loaded.");
        if (!window.peskySupabaseClient) {
          window.peskySupabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        }
        return window.peskySupabaseClient;
      })
      .catch((error) => {
        clientPromise = null;
        throw error;
      });
  }
  return clientPromise;
}

export default getSupabaseClient;
