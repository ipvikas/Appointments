insert into public.host_settings (
  singleton,
  timezone,
  vpa,
  display_name,
  fee_paise
)
values (
  true,
  'Asia/Kolkata',
  'provider@upi',
  'Demo Provider',
  80000
)
on conflict (singleton) do nothing;
