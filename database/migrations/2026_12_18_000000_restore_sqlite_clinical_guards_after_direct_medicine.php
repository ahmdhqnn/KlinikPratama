<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::connection()->getDriverName() !== 'sqlite') {
            return;
        }

        // SQLite may rebuild a table when foreign keys or columns change, discarding its
        // triggers. Reassert the guards after the patient, visit, prescription, audit,
        // and direct medicine schema upgrades without modifying existing records.
        foreach ([
            'pasien', 'kunjungan', 'screening', 'pemeriksaan', 'resep', 'farmasi',
            'farmasi_mandiris', 'surat_medis', 'informed_consent', 'diagnosa',
            'resep_obat', 'tindakan_kunjungan', 'farmasi_item', 'odontogram_findings',
            'patient_allergies', 'patient_documents', 'dental_soft_tissue_findings',
        ] as $table) {
            $this->guard($table, 'protect_'.$table.'_delete', 'delete', 'Catatan klinis dilindungi');
        }

        foreach (['clinical_audit_events', 'clinical_note_versions', 'screening_versions'] as $table) {
            foreach (['update', 'delete'] as $operation) {
                $this->guard($table, 'protect_'.$table.'_'.$operation, $operation, 'Catatan klinis dilindungi');
            }
        }

        foreach (['diagnosa', 'resep_obat', 'tindakan_kunjungan', 'farmasi_item', 'odontogram_findings', 'dental_soft_tissue_findings'] as $table) {
            if (Schema::hasTable($table)) {
                DB::unprepared("CREATE TRIGGER IF NOT EXISTS protect_{$table}_voided_update BEFORE UPDATE ON {$table} WHEN OLD.voided_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'Entri klinis yang dibatalkan dilindungi'); END");
            }
        }

        foreach ([
            ['general_consents', 'protect_general_consents', 'Bukti consent dilindungi'],
            ['medical_information_release_events', 'protect_information_release', 'Register pelepasan dilindungi'],
            ['pharmacy_staff_credentials', 'protect_pharmacy_credentials', 'Bukti kualifikasi dilindungi'],
            ['pharmacy_clinical_reviews', 'protect_pharmacy_reviews', 'Review farmasi dilindungi'],
            ['pharmacy_direct_reviews', 'protect_pharmacy_direct_reviews', 'Review farmasi langsung dilindungi'],
            ['medical_document_verifications', 'protect_medical_document_verifications', 'Bukti dokumen dilindungi'],
            ['medical_document_verification_events', 'protect_medical_document_verification_events', 'Bukti dokumen dilindungi'],
            ['patient_merge_events', 'protect_patient_merge_events', 'Riwayat penggabungan pasien bersifat append-only'],
        ] as [$table, $prefix, $message]) {
            foreach (['update', 'delete'] as $operation) {
                $this->guard($table, $prefix.'_'.$operation, $operation, $message);
            }
        }
    }

    public function down(): void
    {
        // Restored protections remain in place after rolling back this marker migration.
    }

    private function guard(string $table, string $name, string $operation, string $message): void
    {
        if (Schema::hasTable($table)) {
            DB::unprepared("CREATE TRIGGER IF NOT EXISTS {$name} BEFORE {$operation} ON {$table} BEGIN SELECT RAISE(ABORT, '{$message}'); END");
        }
    }
};
