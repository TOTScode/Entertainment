-- Existing profile/avatar choices never imply permission to publish a Telegram name.
ALTER TABLE users ADD COLUMN public_name INTEGER NOT NULL DEFAULT 0 CHECK(public_name IN (0,1));
CREATE TRIGGER blocked_public_name BEFORE UPDATE OF public_name ON users
WHEN NEW.blocked_at IS NOT NULL AND NEW.public_name=1
BEGIN SELECT RAISE(ABORT,'account_blocked'); END;
