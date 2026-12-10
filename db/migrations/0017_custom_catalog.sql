-- Admin-managed country and service catalogue. Custom rows remain visible when upstream supply is absent.
CREATE TABLE IF NOT EXISTS custom_countries (
  code varchar(3) PRIMARY KEY,
  name varchar(80) NOT NULL,
  dial_code varchar(12) NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS custom_catalog_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code varchar(3) NOT NULL REFERENCES custom_countries(code) ON UPDATE CASCADE ON DELETE CASCADE,
  service_id varchar(120) NOT NULL,
  service_name varchar(100) NOT NULL,
  price_minor integer NOT NULL CHECK (price_minor > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(country_code, service_id)
);
CREATE INDEX IF NOT EXISTS custom_catalog_services_active_idx ON custom_catalog_services(country_code, active);
INSERT INTO custom_countries(code,name,dial_code,active,sort_order) VALUES
 ('AE','United Arab Emirates','+971',true,1),
 ('SA','Saudi Arabia','+966',true,2),
 ('CH','Switzerland','+41',true,3),
 ('KR','South Korea','+82',true,4),
 ('MX','Mexico','+52',true,5),
 ('US','United States','+1',true,6),
 ('IN','India','+91',true,7),
 ('CN','China','+86',true,8),
 ('ID','Indonesia','+62',true,9),
 ('PH','Philippines','+63',true,10)
ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,dial_code=EXCLUDED.dial_code,active=true;

INSERT INTO landing_countries(code,sort_order,active)
VALUES ('AE',1,true),('SA',2,true),('CH',3,true),('KR',4,true),('MX',5,true),('US',6,true),('IN',7,true),('CN',8,true)
ON CONFLICT(code) DO UPDATE SET active=true;
