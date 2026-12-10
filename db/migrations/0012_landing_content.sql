-- Admin-editable landing page content: FAQ entries and featured countries.
CREATE TABLE IF NOT EXISTS landing_faqs (
  id serial PRIMARY KEY,
  question text NOT NULL CHECK (length(question) BETWEEN 3 AND 160),
  answer text NOT NULL CHECK (length(answer) BETWEEN 3 AND 1200),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS landing_countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO landing_countries (code, sort_order) SELECT c, o FROM (VALUES ('US',1),('CA',2),('GB',3),('DE',4),('AU',5)) AS v(c,o)
  WHERE NOT EXISTS (SELECT 1 FROM landing_countries);
