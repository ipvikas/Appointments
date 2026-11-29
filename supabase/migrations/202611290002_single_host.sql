create unique index if not exists profiles_single_host_only
  on public.profiles (role)
  where role = 'host';
