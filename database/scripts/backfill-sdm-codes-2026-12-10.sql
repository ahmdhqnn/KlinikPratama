-- Backfill sekali jalan untuk aturan Kode SDM terbaru (NakesController::staffCode).
-- Hanya menyentuh nakes.kode dan nakes.str_berlaku_sampai.
-- Idempoten: baris yang sudah sesuai tidak diubah. Jalankan psql dengan ON_ERROR_STOP.
BEGIN;

CREATE TEMP TABLE sdm_backfill_plan ON COMMIT DROP AS
SELECT id, kode AS kode_lama,
       'SDM-' || CASE WHEN kategori = 'medis' THEN 'MED' ELSE 'NON' END || '-' ||
       CASE jabatan
           WHEN 'dokter' THEN 'DOK' WHEN 'perawat' THEN 'PRW' WHEN 'bidan' THEN 'BDN'
           WHEN 'terapis_gigi' THEN 'TGM' WHEN 'farmasi' THEN 'TTK' WHEN 'apotek' THEN 'APT'
           WHEN 'pendaftaran' THEN 'PDF' WHEN 'lab' THEN 'LAB' WHEN 'petugas_lab' THEN 'LAB'
       END || '-' || lpad(id::text, 6, '0') AS kode_baru
FROM nakes
WHERE jabatan IN ('dokter','perawat','bidan','terapis_gigi','farmasi','apotek','pendaftaran','lab','petugas_lab')
  AND kode IS DISTINCT FROM 'SDM-' || CASE WHEN kategori = 'medis' THEN 'MED' ELSE 'NON' END || '-' ||
       CASE jabatan
           WHEN 'dokter' THEN 'DOK' WHEN 'perawat' THEN 'PRW' WHEN 'bidan' THEN 'BDN'
           WHEN 'terapis_gigi' THEN 'TGM' WHEN 'farmasi' THEN 'TTK' WHEN 'apotek' THEN 'APT'
           WHEN 'pendaftaran' THEN 'PDF' WHEN 'lab' THEN 'LAB' WHEN 'petugas_lab' THEN 'LAB'
       END || '-' || lpad(id::text, 6, '0');

DO $$
DECLARE
    collisions integer;
    unknown_positions integer;
BEGIN
    SELECT count(*) INTO collisions
    FROM sdm_backfill_plan p
    JOIN nakes n ON n.kode = p.kode_baru AND n.id <> p.id;
    IF collisions > 0 THEN
        RAISE EXCEPTION 'Backfill dibatalkan: % kode SDM bentrok dengan baris lain.', collisions;
    END IF;

    SELECT count(*) INTO unknown_positions
    FROM nakes
    WHERE jabatan NOT IN ('dokter','perawat','bidan','terapis_gigi','farmasi','apotek','pendaftaran','lab','petugas_lab');
    IF unknown_positions > 0 THEN
        RAISE EXCEPTION 'Backfill dibatalkan: % baris berjabatan tak dikenal.', unknown_positions;
    END IF;
END $$;

UPDATE nakes n
SET kode = p.kode_baru,
    str_berlaku_sampai = NULL,
    updated_at = now()
FROM sdm_backfill_plan p
WHERE n.id = p.id;

-- Tanggal STR lama pada baris yang kodenya sudah benar juga dikosongkan.
UPDATE nakes
SET str_berlaku_sampai = NULL, updated_at = now()
WHERE str_berlaku_sampai IS NOT NULL;

DO $$
DECLARE
    bad integer;
BEGIN
    SELECT count(*) INTO bad
    FROM nakes
    WHERE kode !~ '^SDM-(MED|NON)-(DOK|PRW|BDN|TGM|TTK|APT|PDF|LAB)-[0-9]{6}$'
       OR kode <> 'SDM-' || CASE WHEN kategori = 'medis' THEN 'MED' ELSE 'NON' END || '-' ||
          CASE jabatan
              WHEN 'dokter' THEN 'DOK' WHEN 'perawat' THEN 'PRW' WHEN 'bidan' THEN 'BDN'
              WHEN 'terapis_gigi' THEN 'TGM' WHEN 'farmasi' THEN 'TTK' WHEN 'apotek' THEN 'APT'
              WHEN 'pendaftaran' THEN 'PDF' WHEN 'lab' THEN 'LAB' WHEN 'petugas_lab' THEN 'LAB'
          END || '-' || lpad(id::text, 6, '0')
       OR str_berlaku_sampai IS NOT NULL;
    IF bad > 0 THEN
        RAISE EXCEPTION 'Verifikasi gagal: % baris belum sesuai aturan.', bad;
    END IF;
END $$;

COMMIT;
