-- Cupo: hasta 5 equipos por horario · equipos de 5 a 6 personas
-- ⚠️ Aplicar SOLO al publicar la rama rediseno-menu (la base es la misma que usa producción):
--    con la versión actual en producción, una reserva de 4 personas fallaría.

-- Equipos de 5 a 6 personas
alter table public.reservas drop constraint if exists reservas_personas_check;
alter table public.reservas add constraint reservas_personas_check check (personas between 5 and 6);

-- Máximo 5 equipos por horario
create or replace function public.check_cupo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.slot_id));
  if (select count(*) from public.reservas where slot_id = new.slot_id) >= 5 then
    raise exception 'HORARIO_LLENO' using errcode = 'P0001';
  end if;
  return new;
end $$;
