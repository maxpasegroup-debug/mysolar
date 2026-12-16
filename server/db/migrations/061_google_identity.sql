-- Existing users keep their email, password and membership history.
ALTER TABLE users ADD COLUMN google_subject text UNIQUE;
