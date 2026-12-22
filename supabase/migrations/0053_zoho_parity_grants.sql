-- 0053: Let signed-in people read the tables added in 0050 and 0051.
-- 0003 removed the default table privileges, so a new table needs its own SELECT grant. Without it saved views, to-do comments and saved reports
-- can be written (through the security-definer functions) but always read back as "permission denied". Row level security still decides which rows each person sees,
-- and every write still goes through the functions: no INSERT, UPDATE or DELETE is granted here.
grant select on public.task_notes, public.saved_views, public.saved_reports to authenticated;
