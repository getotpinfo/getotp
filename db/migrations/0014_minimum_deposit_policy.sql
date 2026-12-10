INSERT INTO app_settings (key, value)
VALUES ('minimum_deposit_minor', '1000')
ON CONFLICT (key) DO NOTHING;
