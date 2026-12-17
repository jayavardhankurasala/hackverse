-- Profile fields used by student registration and profile pages.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS roll_number text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS branch text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS year text;
