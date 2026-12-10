-- Configurable provider order. Provider secrets remain in the deployment secret store.
INSERT INTO providers (internal_key, status)
VALUES ('smspool','enabled'), ('juicysms','enabled'), ('fivesim','disabled')
ON CONFLICT (internal_key) DO NOTHING;

INSERT INTO app_settings (key, value)
VALUES ('sms_provider_routing', '{"primary":"smspool","fallbacks":["juicysms"]}')
ON CONFLICT (key) DO NOTHING;
