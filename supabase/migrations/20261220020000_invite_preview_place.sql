-- The invite page shows the destination's photo: invite_preview() now
-- includes the trip's Google place id. Otherwise unchanged.

create or replace function public.invite_preview(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'valid', i.revoked_at is null and i.expires_at > now()
             and (i.max_uses is null or i.uses < i.max_uses),
    'reason', case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.max_uses is not null and i.uses >= i.max_uses then 'used_up'
    end,
    'role', i.role,
    'expires_at', i.expires_at,
    'trip', jsonb_build_object('id', t.id, 'title', t.title, 'destination', t.destination,
                               'place_id', t.place_id,
                               'start_date', t.start_date, 'end_date', t.end_date),
    'owner', (select jsonb_build_object('display_name', p.display_name, 'username', p.username,
                                        'avatar_url', p.avatar_url)
              from public.profiles p where p.id = t.owner_id)
  )
  from public.trip_invites i
  join public.trips t on t.id = i.trip_id
  where i.token = p_token;
$$;
