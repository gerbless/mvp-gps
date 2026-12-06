-- Clients that stop the MVP-30 migration: no RUT, or one that is not a valid Chilean RUT.
-- It needs nothing from the migration, so it runs before it on any project, read-only.
-- The same rule as canonical_rut: a body of 7 or 8 digits, a hyphen and a check digit by modulus 11,
-- with dots anywhere, spaces at the ends and a lowercase k accepted.
with cleaned as (
  select id, name, rut, upper(btrim(replace(rut, '.', ''))) as value from clients
), shaped as (
  select *, split_part(value, '-', 1) as body, split_part(value, '-', 2) as digit
  from cleaned
  where value ~ '^[0-9]{7,8}-[0-9K]$'
), expected as (
  select id, digit,
         11 - (sum(substr(body, length(body) - i, 1)::int * (2 + i % 6)) % 11) as check_value
  from shaped, generate_series(0, 7) as i
  where i < length(body)
  group by id, digit
)
select c.id, c.name, c.rut
from clients c
left join expected e on e.id = c.id
where e.id is null
   or e.digit <> case e.check_value when 11 then '0' when 10 then 'K' else e.check_value::text end
order by c.name;
