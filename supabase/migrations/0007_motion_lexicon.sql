-- How the voices say TaxStreem's terms: each rule becomes part of an ElevenLabs pronunciation dictionary that
-- every voiceover uses. "say" is a plain-spelling alias; "ipa" (optional) is a phoneme rule for Eleven v3 and v4.
create table if not exists public.motion_lexicon (
  id uuid primary key default gen_random_uuid(),
  term text not null unique,
  say text not null default '',
  ipa text,
  note text not null default '',
  case_sensitive boolean not null default true,
  active boolean not null default true,
  updated_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint motion_lexicon_has_sound check (length(trim(say)) > 0 or length(trim(coalesce(ipa, ''))) > 0)
);
alter table public.motion_lexicon enable row level security;
create policy "team read" on public.motion_lexicon for select using (public.is_member());
create policy "producers add" on public.motion_lexicon for insert with check (public.has_role(array['admin', 'producer']));
create policy "producers edit" on public.motion_lexicon for update using (public.has_role(array['admin', 'producer'])) with check (public.has_role(array['admin', 'producer']));
create policy "producers delete" on public.motion_lexicon for delete using (public.has_role(array['admin', 'producer']));

-- small shared studio state the functions keep (e.g. the ElevenLabs dictionary that matches the rules)
create table if not exists public.motion_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.motion_settings enable row level security;
create policy "team read" on public.motion_settings for select using (public.is_member());
create policy "team write" on public.motion_settings for insert with check (public.is_member());
create policy "team update" on public.motion_settings for update using (public.is_member()) with check (public.is_member());

insert into public.motion_lexicon (term, say, note) values
  ('NRS', 'N. R. S.', 'Nigeria Revenue Service, letter by letter'),
  ('FIRS', 'F. I. R. S.', 'the old name of the NRS, letter by letter'),
  ('LIRS', 'L. I. R. S.', 'Lagos State Internal Revenue Service, letter by letter'),
  ('Rev360', 'Rev three-sixty', 'the NRS filing portal'),
  ('CIT', 'C. I. T.', 'company income tax, letter by letter'),
  ('PIT', 'P. I. T.', 'personal income tax, letter by letter (never "pit")'),
  ('VAT', 'V. A. T.', 'letter by letter; change to "vat" to say it as one word'),
  ('WHT', 'W. H. T.', 'withholding tax, letter by letter; change to "withholding tax" to say it in full'),
  ('PAYE', 'P. A. Y. E.', 'letter by letter'),
  ('TIN', 'T. I. N.', 'tax identification number, letter by letter'),
  ('TCC', 'T. C. C.', 'tax clearance certificate, letter by letter'),
  ('CAC', 'C. A. C.', 'Corporate Affairs Commission, letter by letter'),
  ('NTA', 'N. T. A.', 'Nigeria Tax Act, letter by letter'),
  ('SME', 'S. M. E.', 'letter by letter'),
  ('SMEs', 'S. M. Es', 'letter by letter, plural'),
  ('TaxStreem', 'Tax Stream', 'the brand: two words, stream as in water')
on conflict (term) do nothing;
