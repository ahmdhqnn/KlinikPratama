-- Koreksi cakupan poli setelah migrasi 2026_12_08_100000.
-- Migrasi memindahkan SEMUA akun pendaftaran tanpa poli ke Poli Umum, termasuk
-- akun gigi. Hanya akun yang email/namanya menyebut poli gigi yang dikoreksi.
BEGIN;

UPDATE users
SET poliklinik_id = (SELECT id FROM poliklinik WHERE jenis = 'gigi' AND is_active AND deleted_at IS NULL ORDER BY id LIMIT 1)
WHERE role = 'pendaftaran'
  AND poliklinik_id = (SELECT id FROM poliklinik WHERE jenis = 'umum' AND is_active AND deleted_at IS NULL ORDER BY id LIMIT 1)
  AND (lower(email) LIKE '%gigi%' OR lower(name) LIKE '%gigi%');

DO $$
DECLARE
    gigi_id bigint;
    wrong integer;
BEGIN
    SELECT id INTO gigi_id FROM poliklinik WHERE jenis = 'gigi' AND is_active AND deleted_at IS NULL ORDER BY id LIMIT 1;
    SELECT count(*) INTO wrong FROM users
    WHERE role = 'pendaftaran' AND (lower(email) LIKE '%gigi%' OR lower(name) LIKE '%gigi%')
      AND poliklinik_id IS DISTINCT FROM gigi_id;
    IF wrong > 0 THEN
        RAISE EXCEPTION 'Koreksi poli belum sesuai untuk % akun pendaftaran gigi.', wrong;
    END IF;
END $$;

COMMIT;
