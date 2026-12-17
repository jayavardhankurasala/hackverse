import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'

test('migrations enforce student, staff and admin ticket permissions', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
      GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
    `)
    const dir = new URL('../supabase/migrations/', import.meta.url)
    for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, dir), 'utf8'))
    }
    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      INSERT INTO auth.users VALUES
      ('00000000-0000-0000-0000-000000000001'),
      ('00000000-0000-0000-0000-000000000002'),
      ('00000000-0000-0000-0000-000000000003');
      INSERT INTO public.profiles(user_id,full_name,email,role) VALUES
      ('00000000-0000-0000-0000-000000000001','Student','student@example.test','STUDENT'),
      ('00000000-0000-0000-0000-000000000002','Staff','staff@example.test','STAFF'),
      ('00000000-0000-0000-0000-000000000003','Admin','admin@example.test','ADMIN');
      SET ROLE authenticated;
      SET request.jwt.claim.role = 'authenticated';
      SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
    `)
    await assert.rejects(db.exec("UPDATE public.profiles SET role='ADMIN' WHERE user_id=auth.uid()"), /privileges/)
    await assert.rejects(db.exec(`INSERT INTO public.service_requests(ticket_number,title,description,category,created_by,status)
      VALUES ('bad','Test','Test request','Electrical',auth.uid(),'RESOLVED')`), /initial request/)
    await db.exec(`INSERT INTO public.service_requests(id,ticket_number,title,description,category,created_by)
      VALUES ('00000000-0000-0000-0000-000000000010','test-1','Test','Test request','Electrical',auth.uid())`)
    await db.exec("SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003'")
    await db.exec(`UPDATE public.service_requests SET assigned_to='00000000-0000-0000-0000-000000000002', status='ASSIGNED'
      WHERE id='00000000-0000-0000-0000-000000000010'`)
    await db.exec("SET request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002'")
    await db.exec("UPDATE public.service_requests SET status='IN_PROGRESS' WHERE id='00000000-0000-0000-0000-000000000010'")
    await db.exec("UPDATE public.service_requests SET status='RESOLVED', resolution_note='Repaired safely' WHERE id='00000000-0000-0000-0000-000000000010'")
    const result = await db.query("SELECT status FROM public.service_requests WHERE id='00000000-0000-0000-0000-000000000010'")
    assert.equal(result.rows[0].status, 'RESOLVED')
    await assert.rejects(db.exec("UPDATE public.service_requests SET status='SUBMITTED' WHERE id='00000000-0000-0000-0000-000000000010'"), /transition/)
    await assert.rejects(db.exec('SELECT * FROM public.claim_alerts(NULL)'), /permission denied/)
    await db.exec('RESET ROLE')
    await db.exec(`INSERT INTO public.alert_outbox(request_id,payload)
      VALUES ('00000000-0000-0000-0000-000000000010','{"ticketNumber":"test-1"}')`)
    const claimed = await db.query('SELECT * FROM public.claim_alerts(NULL)')
    assert.equal(claimed.rows.length, 1)
    assert.equal(claimed.rows[0].attempts, 1)
    const leased = await db.query('SELECT * FROM public.claim_alerts(NULL)')
    assert.equal(leased.rows.length, 0)

  } finally { await db.close() }
})
