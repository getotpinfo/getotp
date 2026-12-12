-- Expand the admin-managed catalogue with a broad country baseline and common OTP services.
-- IDs are suggested provider aliases from the existing app catalogue. A row is only purchasable
-- when a connected provider returns the exact country/service pair as available; otherwise the
-- public catalogue explicitly marks it unavailable. Prices are customer-facing USD list prices.
INSERT INTO custom_countries(code,name,dial_code,active,sort_order) VALUES
 ('US','United States','+1',true,1),('CA','Canada','+1',true,2),('GB','United Kingdom','+44',true,3),
 ('DE','Germany','+49',true,4),('AU','Australia','+61',true,5),('FR','France','+33',true,6),
 ('NL','Netherlands','+31',true,7),('ES','Spain','+34',true,8),('IT','Italy','+39',true,9),
 ('PL','Poland','+48',true,10),('SE','Sweden','+46',true,11),('IN','India','+91',true,12),
 ('AE','United Arab Emirates','+971',true,13),('SA','Saudi Arabia','+966',true,14),('CH','Switzerland','+41',true,15),
 ('KR','South Korea','+82',true,16),('CN','China','+86',true,17),('NG','Nigeria','+234',true,18),
 ('BR','Brazil','+55',true,19),('MX','Mexico','+52',true,20),('ID','Indonesia','+62',true,21),
 ('PH','Philippines','+63',true,22),('TR','Türkiye','+90',true,23),('UA','Ukraine','+380',true,24),
 ('ZA','South Africa','+27',true,25),('JP','Japan','+81',true,26),('RU','Russia','+7',true,27),
 ('IE','Ireland','+353',true,28),('BE','Belgium','+32',true,29),('AT','Austria','+43',true,30),
 ('DK','Denmark','+45',true,31),('NO','Norway','+47',true,32),('FI','Finland','+358',true,33),
 ('RO','Romania','+40',true,34),('TH','Thailand','+66',true,35),('CO','Colombia','+57',true,36),
 ('VN','Vietnam','+84',true,37),('AR','Argentina','+54',true,38),('EG','Egypt','+20',true,39)
ON CONFLICT(code) DO NOTHING;

WITH countries(code) AS (
  VALUES ('US'),('CA'),('GB'),('DE'),('AU'),('FR'),('IN'),('AE'),('SA'),('BR'),
         ('MX'),('ID'),('PH'),('JP'),('NG'),('ZA'),('TR'),('ES'),('NL'),('IT')
), services(service_id,service_name,price_minor) AS (
  VALUES
    ('wa','WhatsApp',125),('tg','Telegram',100),('go','Google',125),('fb','Facebook',125),
    ('ig','Instagram',125),('tw','Twitter / X',150),('tt','TikTok',125),('ds','Discord',100),
    ('sn','Snapchat',150),('li','LinkedIn',175),('mm','Microsoft',125),('ap','Apple',175),
    ('am','Amazon',125),('ub','Uber',125),('nf','Netflix',150),('pp','PayPal',175),
    ('oi','Tinder',150),('wc','WeChat',150),('vi','Viber',125),('ot','OpenAI',200)
)
INSERT INTO custom_catalog_services(country_code,service_id,service_name,price_minor,active)
SELECT c.code,s.service_id,s.service_name,s.price_minor,true
FROM countries c CROSS JOIN services s
ON CONFLICT(country_code,service_id) DO NOTHING;

-- Keep the customer-facing country strip in sync with the expanded supported-country baseline.
INSERT INTO landing_countries(code,sort_order,active)
SELECT code,sort_order,true FROM custom_countries WHERE code IN
 ('US','CA','GB','DE','AU','FR','NL','ES','IT','PL','SE','IN','AE','SA','CH','KR','CN','NG','BR','MX','ID','PH','TR','UA','ZA','JP','RU','IE','BE','AT','DK','NO','FI','RO','TH','CO','VN','AR','EG')
ON CONFLICT(code) DO NOTHING;
