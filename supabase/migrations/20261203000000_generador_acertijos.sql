-- Generador de acertijos (rama generador-ia)
-- Tablas privadas: el público (anon) y usuarios autenticados NO pueden leer ni escribir.
-- Solo la función del servidor (/api/generador) entra, con la llave secreta (service role),
-- y únicamente después de que el personal escribe la contraseña del generador.
-- No toca la tabla de reservas.

create extension if not exists pgcrypto;

-- 1. Fichas de obras (las llena el museo)
create table if not exists public.fichas_obras (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 1 and 200),
  autor       text check (char_length(autor) <= 200),
  anio        text check (char_length(anio) <= 60),
  sala        text check (char_length(sala) <= 120),
  tipo        text not null default 'permanente' check (tipo in ('permanente', 'temporal')),
  temporada   text check (char_length(temporada) <= 120),
  datos       text not null check (char_length(datos) between 1 and 8000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 2. Rutas de acertijos (borrador / aprobada)
create table if not exists public.rutas_acertijos (
  id              uuid primary key default gen_random_uuid(),
  titulo          text not null check (char_length(titulo) between 1 and 200),
  modalidad       text not null check (modalidad in ('dia', 'noche')),
  dificultad      text not null check (dificultad in ('facil', 'media', 'dificil')),
  temporada       text check (char_length(temporada) <= 120),
  obras           jsonb not null default '[]'::jsonb,   -- fichas usadas, en orden
  acertijos       jsonb not null default '[]'::jsonb,   -- la cadena de acertijos
  secreto_final   jsonb not null default '{}'::jsonb,
  orden_equipos   jsonb not null default '[]'::jsonb,   -- orden circular de los 5 equipos
  minutos_totales integer,
  advertencias    jsonb not null default '[]'::jsonb,
  estado          text not null default 'borrador' check (estado in ('borrador', 'aprobada')),
  es_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  aprobada_at     timestamptz
);

create index if not exists rutas_acertijos_filtros on public.rutas_acertijos (estado, modalidad, temporada);

-- Seguridad: RLS activado y SIN políticas = nadie con la llave pública puede leer ni escribir.
alter table public.fichas_obras    enable row level security;
alter table public.rutas_acertijos enable row level security;
revoke all on public.fichas_obras    from anon, authenticated;
revoke all on public.rutas_acertijos from anon, authenticated;
