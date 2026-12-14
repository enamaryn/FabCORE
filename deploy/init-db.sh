# Sourced by the official PostgreSQL image on an empty volume only.
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres <<'SQL'
\getenv password FABCORE_DB_PASSWORD
CREATE ROLE fabcore LOGIN PASSWORD :'password';
CREATE DATABASE fabcore OWNER fabcore;
SQL
