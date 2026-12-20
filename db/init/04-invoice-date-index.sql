-- The newest-invoice report orders equal dates by ascending primary key.
CREATE INDEX IF NOT EXISTS idx_invoices_issued_id ON invoices (issued_at DESC, id ASC);
