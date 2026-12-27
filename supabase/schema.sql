-- RAMBU PRO Supabase Database Schema
-- Run this in your Supabase project SQL Editor before connecting production env vars.

create extension if not exists "pgcrypto";

-- 1. Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  default_model text not null default 'gemini-2.5-pro'
    check (default_model in ('gemini-2.5-pro', 'gemini-2.5-flash')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Projects table
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  prompt text not null default '',
  code_html text not null default '',
  is_published boolean not null default false,
  slug text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user_id on public.projects(user_id);
create index if not exists idx_projects_slug on public.projects(slug) where slug is not null;

-- 3. Project versions table (backup history on every generation)
create table if not exists public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  code_html text not null,
  prompt text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_project_versions_project_id on public.project_versions(project_id, created_at desc);

-- 4. Chat messages table
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_project_id on public.chat_messages(project_id, created_at asc);

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_versions enable row level security;
alter table public.chat_messages enable row level security;

-- Profiles RLS
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Projects RLS
create policy "Users can view own projects"
  on public.projects for select
  using (auth.uid() = user_id);

create policy "Anyone can view published projects by slug"
  on public.projects for select
  using (is_published = true and slug is not null);

create policy "Users can create own projects"
  on public.projects for insert
  with check (auth.uid() = user_id);

create policy "Users can update own projects"
  on public.projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own projects"
  on public.projects for delete
  using (auth.uid() = user_id);

-- Project versions RLS
create policy "Users can view own project versions"
  on public.project_versions for select
  using (
    exists (
      select 1 from public.projects
      where projects.id = project_versions.project_id
        and projects.user_id = auth.uid()
    )
  );

create policy "Users can insert own project versions"
  on public.project_versions for insert
  with check (
    exists (
      select 1 from public.projects
      where projects.id = project_versions.project_id
        and projects.user_id = auth.uid()
    )
  );

create policy "Users can delete own project versions"
  on public.project_versions for delete
  using (
    exists (
      select 1 from public.projects
      where projects.id = project_versions.project_id
        and projects.user_id = auth.uid()
    )
  );

-- Chat messages RLS
create policy "Users can view own chat messages"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.projects
      where projects.id = chat_messages.project_id
        and projects.user_id = auth.uid()
    )
  );

create policy "Users can insert own chat messages"
  on public.chat_messages for insert
  with check (
    exists (
      select 1 from public.projects
      where projects.id = chat_messages.project_id
        and projects.user_id = auth.uid()
    )
  );

-- Auto-create profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, default_model)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'gemini-2.5-pro'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Auto-update updated_at column
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();
