select cron.unschedule(jobid) from cron.job
where jobname in ('crm-automation','crm-maintenance','crm-integrations') and username=current_user;
