\getenv app_password VISTA_BOOTSTRAP_APP
\getenv worker_password VISTA_BOOTSTRAP_WORKER
\getenv migrate_password VISTA_BOOTSTRAP_MIGRATE
\getenv pay_password VISTA_BOOTSTRAP_PAY

SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', 'vista_app', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vista_app') \gexec

SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', 'vista_worker', :'worker_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vista_worker') \gexec

SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', 'vista_migrate', :'migrate_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vista_migrate') \gexec

SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L', 'vista_pay', :'pay_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vista_pay') \gexec

SELECT 'CREATE DATABASE vista_dev OWNER vista_migrate'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vista_dev') \gexec
SELECT 'CREATE DATABASE vista_test OWNER vista_migrate'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'vista_test') \gexec

REVOKE CONNECT, TEMPORARY ON DATABASE vista_dev, vista_test FROM PUBLIC;
GRANT CONNECT ON DATABASE vista_dev, vista_test TO vista_app, vista_worker, vista_pay;
