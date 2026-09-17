-- Popula profiles.avatar_url a partir do raw_user_meta_data quando o usuário
-- entra via provider OAuth (Google usa `avatar_url` ou `picture`, a depender
-- da versão do provider). Mantém o comportamento existente para signup por
-- email/senha, onde esses campos simplesmente vêm null.
create or replace function "public"."handle_new_user"() returns trigger
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  v_workspace_id uuid;
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture')
  );

  -- Signup social (Google etc.) não manda "Nome da Família" — em vez de criar
  -- workspace com nome genérico, deixa o usuário sem workspace pra cair no
  -- onboarding obrigatório de /settings/my-spaces/new (router guard redireciona
  -- quem não tem nenhum workspace_members). Signup por email/senha mantém o
  -- comportamento original: workspace padrão nomeado com o "Nome da Família"
  -- do formulário (ou "Casa de {nome}" se não informado).
  -- tr_add_owner_as_member cuida de adicionar o dono como membro admin.
  if coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email' then
    insert into public.workspaces (name, owner_id)
    values (
      coalesce(
        nullif(new.raw_user_meta_data->>'family_name', ''),
        case
          when nullif(new.raw_user_meta_data->>'full_name', '') is not null
            then 'Casa de ' || (new.raw_user_meta_data->>'full_name')
          else null
        end,
        'Minha Casa'
      ),
      new.id
    )
    returning id into v_workspace_id;
  end if;

  return new;
end;
$$;
