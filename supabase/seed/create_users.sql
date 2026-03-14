-- ============================================================
-- Run BOTH blocks in Supabase SQL Editor before npm run seed
-- ============================================================

-- ── Block 1: Helper function to look up user ID by email ──────
CREATE OR REPLACE FUNCTION get_user_id_by_email(p_email TEXT)
RETURNS UUID LANGUAGE sql SECURITY DEFINER AS $$
  SELECT id FROM auth.users WHERE email = p_email LIMIT 1;
$$;

-- ── Block 2: Create the 4 demo users ─────────────────────────
INSERT INTO auth.users (
  id, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, role, aud
)
VALUES
  (
    gen_random_uuid(), 'alice@acme.example',
    crypt('password123', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), 'authenticated', 'authenticated'
  ),
  (
    gen_random_uuid(), 'bob@acme.example',
    crypt('password123', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), 'authenticated', 'authenticated'
  ),
  (
    gen_random_uuid(), 'carol@startup.example',
    crypt('password123', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), 'authenticated', 'authenticated'
  ),
  (
    gen_random_uuid(), 'demo@demo.example',
    crypt('password123', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(), 'authenticated', 'authenticated'
  )
ON CONFLICT (email) DO NOTHING;

-- ── Verify ────────────────────────────────────────────────────
SELECT id, email FROM auth.users
WHERE email IN (
  'alice@acme.example','bob@acme.example',
  'carol@startup.example','demo@demo.example'
);
