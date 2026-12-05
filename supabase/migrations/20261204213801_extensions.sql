-- 20261204213801_extensions.sql
-- Extensiones base. gen_random_uuid() vive en pgcrypto.

create extension if not exists pgcrypto;
