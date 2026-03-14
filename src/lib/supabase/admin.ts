// src/lib/supabase/admin.ts
// Service role client — bypasses RLS.
// RULES:
//   1. Import ONLY in Route Handlers and seed scripts
//   2. Every query MUST include .eq('org_id', verifiedOrgId)
//   3. org_id must come from a verified API key or session — never from user input
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
// Singleton — one client for the process lifetime
let _adminClient: ReturnType<typeof createClient<Database>> | null = null

export function getAdminClient() {
  if (!_adminClient) {
    _adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )
  }
  return _adminClient
}
