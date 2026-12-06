do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('seller-voucher-documents','seller-voucher-documents',false,20971520,
      array['application/pdf','image/jpeg','image/png','image/webp'])
    on conflict(id) do nothing;
    if exists(select 1 from storage.buckets where id='seller-voucher-documents' and public) then
      raise exception 'seller-voucher-documents must be private';
    end if;
    if not exists(select 1 from pg_policies where schemaname='storage'
      and tablename='objects' and policyname='voucher_documents_deny_direct') then
      create policy voucher_documents_deny_direct on storage.objects as restrictive
        for all to anon,authenticated
        using (bucket_id <> 'seller-voucher-documents')
        with check (bucket_id <> 'seller-voucher-documents');
    end if;
  end if;
end $$;
