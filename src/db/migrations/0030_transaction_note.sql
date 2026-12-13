ALTER TABLE transactions ADD COLUMN note text;
--> statement-breakpoint
DROP TRIGGER IF EXISTS transactions_resource_version;
--> statement-breakpoint
CREATE TRIGGER transactions_resource_version AFTER UPDATE OF
  account_id, date, effective_date, processed_date, original_amount, original_currency,
  charged_amount, charged_currency, description, note, category, expense_owner_type,
  expense_owner_member_id, owner_source, owner_confidence, owner_review_reason,
  ignored, inclusion_source, needs_review, review_reason, confidence
ON transactions BEGIN
  UPDATE transactions SET resource_version = OLD.resource_version + 1 WHERE id = NEW.id;
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS transactions_fts_insert;
--> statement-breakpoint
DROP TRIGGER IF EXISTS transactions_fts_delete;
--> statement-breakpoint
DROP TRIGGER IF EXISTS transactions_fts_update;
--> statement-breakpoint
DROP TABLE IF EXISTS transactions_fts;
--> statement-breakpoint
CREATE VIRTUAL TABLE transactions_fts USING fts5(
  description,
  memo,
  note,
  content='transactions',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);
--> statement-breakpoint
CREATE TRIGGER transactions_fts_insert AFTER INSERT ON transactions BEGIN
  INSERT INTO transactions_fts(rowid, description, memo, note)
  VALUES (new.id, new.description, COALESCE(new.memo, ''), COALESCE(new.note, ''));
END;
--> statement-breakpoint
CREATE TRIGGER transactions_fts_delete AFTER DELETE ON transactions BEGIN
  INSERT INTO transactions_fts(transactions_fts, rowid, description, memo, note)
  VALUES ('delete', old.id, old.description, COALESCE(old.memo, ''), COALESCE(old.note, ''));
END;
--> statement-breakpoint
CREATE TRIGGER transactions_fts_update AFTER UPDATE OF description, memo, note ON transactions BEGIN
  INSERT INTO transactions_fts(transactions_fts, rowid, description, memo, note)
  VALUES ('delete', old.id, old.description, COALESCE(old.memo, ''), COALESCE(old.note, ''));
  INSERT INTO transactions_fts(rowid, description, memo, note)
  VALUES (new.id, new.description, COALESCE(new.memo, ''), COALESCE(new.note, ''));
END;
--> statement-breakpoint
INSERT INTO transactions_fts(transactions_fts) VALUES('rebuild');
