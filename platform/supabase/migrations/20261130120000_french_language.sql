-- Add French to the languages an organisation can set as its default
-- (organisation_settings, 20261130000000_security_and_office_settings.sql).
alter table public.organisation_settings
  drop constraint if exists organisation_settings_default_language_check;
alter table public.organisation_settings
  add constraint organisation_settings_default_language_check
  check (default_language in ('en', 'es', 'sq', 'cs', 'fr'));
