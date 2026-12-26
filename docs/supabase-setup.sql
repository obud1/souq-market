-- غالي v7: إعداد الحفظ الدائم في Supabase (يُشغَّل مرة واحدة في SQL Editor بحساب صاحب المشروع)
-- 1) جدول حالة التطبيق (JSONB) — الحسابات والإعلانات والصفقات وكل شيء
create table if not exists public.ghali_state (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
-- قفل الجدول تمامًا عن المتصفح/المفاتيح العامة؛ الخادم فقط بمفتاح service_role يتجاوز RLS
alter table public.ghali_state enable row level security;
-- لا سياسات عامة عمدًا: لا قراءة ولا كتابة إلا من الخادم بمفتاح service_role السري
-- صلاحيات Data API لدور الخادم فقط (بدونها يفشل الاتصال في المشاريع الجديدة)
grant usage on schema public to service_role;
grant all on table public.ghali_state to service_role;
notify pgrst, 'reload schema';

-- 2) مخزن صور الإعلانات (bucket خاص، ليس عامًا)
insert into storage.buckets (id, name, public)
values ('ghali-photos', 'ghali-photos', false)
on conflict (id) do nothing;
-- الصور تُرفع وتُقرأ من الخادم فقط بمفتاح service_role، وتُقدَّم للمستخدمين عبر /uploads/...
