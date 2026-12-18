<?php

namespace App\Http\Controllers;

use App\AuditLogQuery;
use App\ClinicScopeResolver;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AdminAssistanceAuditController extends Controller
{
    private const ACTION_LABELS = [
        'visit.registered' => 'Kunjungan didaftarkan admin',
        'visit.updated' => 'Data kunjungan diperbarui admin',
        'visit.cancelled' => 'Kunjungan dibatalkan admin',
        'visit.arrived' => 'Kedatangan pasien dicatat admin',
        'visit.arrival_corrected' => 'Waktu kedatangan dikoreksi admin',
        'patient.manual_registration' => 'Pasien didaftarkan admin',
        'patient.identity_updated' => 'Data pasien diperbarui admin',
        'patient.membership_verified' => 'Kepesertaan pasien diverifikasi admin',
        'patient.merge' => 'Data pasien digabung admin',
        'membership.updated' => 'Data kepesertaan diperbarui admin',
        'membership.verified' => 'Kepesertaan diverifikasi admin',
        'admin_assistance.started' => 'Bantuan pemeriksaan dimulai',
        'admin_assistance.draft_write' => 'Draf pemeriksaan disimpan',
        'admin_assistance.reviewed' => 'Draf ditinjau dokter',
        'admin_assistance.attempt_rejected' => 'Percobaan bantuan ditolak/gagal',
        'admin_assistance.screening_start' => 'Bantuan pengkajian dimulai',
        'admin_assistance.screening_write' => 'Pengkajian dibantu admin',
        'nursing_procedure.started' => 'Tindakan perawat dimulai',
        'nursing_procedure.complete' => 'Tindakan perawat diselesaikan',
        'pharmacy.draft_saved' => 'Draf farmasi disimpan',
        'pharmacy.external_prescription' => 'Resep luar dicatat',
        'pharmacy.dispensed' => 'Penyerahan resep diselesaikan',
        'pharmacy.direct_dispensed' => 'Obat langsung diberikan',
    ];

    public function index(Request $request): Response
    {
        $filters = $request->validate([
            'dari' => ['nullable', 'date_format:Y-m-d', 'required_with:sampai', 'before_or_equal:sampai'],
            'sampai' => ['nullable', 'date_format:Y-m-d', 'required_with:dari', 'after_or_equal:dari'],
            'aksi' => ['nullable', 'in:'.implode(',', array_keys(self::ACTION_LABELS))],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $from = $filters['dari'] ?? today()->subDays(30)->toDateString();
        $to = $filters['sampai'] ?? today()->toDateString();

        $events = app(AuditLogQuery::class)->query($filters, app(ClinicScopeResolver::class)->scopedClinicIdOrFail($request->user()))
            ->whereIn('events.action', array_keys(self::ACTION_LABELS))
            ->where(function ($query): void {
                $query->whereIn('events.actor_role', ['super_admin', 'admin'])
                    ->orWhere(fn ($review) => $review->where('events.action', 'admin_assistance.reviewed')->where('events.actor_role', 'dokter'));
            })
            ->paginate(15)
            ->withQueryString();

        return Inertia::render('admin/audit-bantuan', [
            'filters' => ['from' => $from, 'to' => $to, 'action' => $filters['aksi'] ?? '', 'search' => $filters['q'] ?? ''],
            'actions' => collect(self::ACTION_LABELS)->map(fn (string $label, string $key): array => ['key' => $key, 'label' => $label])->values(),
            'events' => [
                'data' => $events->getCollection()->map(function (object $event): array {
                    $metadata = is_string($event->metadata) ? json_decode($event->metadata, true) : [];
                    $metadata = is_array($metadata) ? $metadata : [];

                    return [
                        'id' => (int) $event->id,
                        'action' => $event->action,
                        'label' => self::ACTION_LABELS[$event->action] ?? $event->action,
                        'actor' => $event->actor_name ?? 'Akun tidak tersedia',
                        'actorId' => $event->actor_id,
                        'actorRole' => $event->actor_role,
                        'requestId' => $event->request_id,
                        'occurredAt' => Carbon::parse($event->occurred_at)->toIso8601String(),
                        'visitNumber' => $event->visit_number,
                        'clinic' => $event->clinic_name,
                        'reason' => is_string($metadata['reason'] ?? null) && trim($metadata['reason']) !== '' ? trim($metadata['reason']) : null,
                        'result' => $event->action === 'admin_assistance.attempt_rejected'
                            ? match ($metadata['failure_kind'] ?? null) {
                                'access_denied' => 'Akses ditolak',
                                'server_error' => 'Gangguan sistem',
                                'validation_or_workflow' => 'Validasi atau tahapan layanan',
                                default => 'Penyebab belum tercatat',
                            }
                            : match ($event->outcome) {
                                'success' => 'Berhasil',
                                'denied' => 'Ditolak',
                                'failed', 'error' => 'Gagal',
                                default => 'Hasil belum tercatat',
                            },
                    ];
                })->values(),
                'currentPage' => $events->currentPage(),
                'lastPage' => $events->lastPage(),
                'from' => $events->firstItem(),
                'to' => $events->lastItem(),
                'total' => $events->total(),
                'previousUrl' => $events->previousPageUrl(),
                'nextUrl' => $events->nextPageUrl(),
            ],
        ]);
    }
}
