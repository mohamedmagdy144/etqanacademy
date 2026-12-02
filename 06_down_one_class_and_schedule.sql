-- Rolls back 06 (class_sessions rows would be lost: export first if used).
drop table public.class_sessions;
drop function public.admin_set_student_class(uuid, uuid);
drop index public.students_name_birth_unique;
alter table public.class_students drop constraint class_students_one_class;
