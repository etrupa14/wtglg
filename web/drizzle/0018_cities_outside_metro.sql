-- Three areas outside Metro Manila the owner has places in (2026-12-28). Insert-only: a city an admin already added stays as it is.
-- Centres from OpenStreetMap. Listed after the 25 seeded cities; admins own them from here on.
INSERT INTO "destinations" ("slug", "name", "kind", "province", "island_group", "center", "tagline", "is_active", "sort_order") VALUES
	('san-rafael', 'San Rafael', 'municipality', 'Bulacan', 'Luzon', ST_Point(120.9637, 14.9581), 'Bulacan', true, 26),
	('san-fernando', 'San Fernando', 'city', 'Pampanga', 'Luzon', ST_Point(120.6934, 15.0278), 'Pampanga', true, 27),
	('clark', 'Clark', 'area', 'Pampanga', 'Luzon', ST_Point(120.5274, 15.1811), 'Pampanga', true, 28)
ON CONFLICT ("slug") DO NOTHING;
