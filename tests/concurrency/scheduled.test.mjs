import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startPg } from './pgenv.mjs';

test('scheduled jobs on a migrated database with simulated cron, vault and HTTP transport', async () => {
  const db = await startPg();
  try {
    const sql = readFileSync('supabase/operations/workers.sql','utf8').replace(/^create extension .*$/gm,'');
    const run = sql => db.pool.query(sql);
    await run(`create schema cron; create schema net; create schema vault;
      create table vault.decrypted_secrets(name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('crm_scheduler_url','https://abcdefghijklmnopqrst.supabase.co'),('crm_scheduler_token',repeat('x',64));
      create table cron.commands(name text primary key, command text);
      create function cron.schedule(text,text,text) returns void language sql as $$insert into cron.commands values ($1,$3) on conflict(name) do update set command=$3$$;
      create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language plpgsql as $$
      begin if headers->>'x-crm-scheduler' is distinct from repeat('x',64) then raise exception 'bad token'; end if; return 1; end $$;`);
    await run(sql);
    await run(sql);
    const jobs = (await run('select command from cron.commands')).rows;
    assert.equal(jobs.length, 3);
    for (const job of jobs) await run(job.command);
    assert.equal((await run("select count(*)::int n from public.worker_heartbeats where instance='supabase-cron'")).rows[0].n, 2);
    assert.equal((await run("select has_schema_privilege('authenticated','crm_scheduler','usage') as allowed")).rows[0].allowed, false);
  } finally { await db.stop(); }
});
