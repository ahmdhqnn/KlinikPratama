<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('clinical_audit_events')
            ->where('action', 'odontogram.calculus_coverage')
            ->where('outcome', 'success')
            ->orderBy('id')
            ->select(['id', 'actor_id', 'kunjungan_id', 'occurred_at', 'metadata'])
            ->chunk(100, function ($events): void {
                foreach ($events as $event) {
                    $metadata = json_decode($event->metadata ?? 'null', true);
                    if (! is_array($metadata)
                        || isset($metadata['group_id'])
                        || ! in_array($metadata['scope'] ?? null, ['ra', 'rb', 'ra_rb', 'selected'], true)
                        || ! is_int($metadata['saved_count'] ?? null)
                        || $metadata['saved_count'] < 2
                        || ! $event->actor_id
                        || ! $event->kunjungan_id) {
                        continue;
                    }

                    DB::transaction(function () use ($event, $metadata): void {
                        // Old batch writes and its audit event share one database second.
                        // Include cancelled rows so later individual corrections do not
                        // prevent identifying the original batch.
                        $findings = DB::table('odontogram_findings')
                            ->where('kunjungan_id', $event->kunjungan_id)
                            ->where('recorded_by_user_id', $event->actor_id)
                            ->where('finding_code', 'calculus')
                            ->where('surface', 'W')
                            ->where('created_at', $event->occurred_at)
                            ->whereNull('details')
                            ->lockForUpdate()
                            ->get(['id', 'tooth_fdi']);

                        if ($findings->count() !== $metadata['saved_count']) {
                            return;
                        }

                        $scope = $metadata['scope'];
                        if ($findings->contains(function ($finding) use ($scope): bool {
                            $quadrant = substr($finding->tooth_fdi, 0, 1);

                            return ($scope === 'ra' && ! in_array($quadrant, ['1', '2', '5', '6'], true))
                                || ($scope === 'rb' && ! in_array($quadrant, ['3', '4', '7', '8'], true));
                        })) {
                            return;
                        }

                        $details = json_encode([
                            'coverage_group_id' => (string) Str::uuid(),
                            'coverage_scope' => $scope,
                            'coverage_audit_event_id' => $event->id,
                        ], JSON_THROW_ON_ERROR);

                        DB::table('odontogram_findings')
                            ->whereIn('id', $findings->pluck('id'))
                            ->whereNull('details')
                            ->whereNull('voided_at')
                            ->update(['details' => $details]);
                    });
                }
            });
    }

    public function down(): void
    {
        // Keep clinical provenance and any later individual corrections intact.
    }
};
