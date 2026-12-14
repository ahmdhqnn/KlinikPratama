<?php

namespace App;

use Carbon\Carbon;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AuditLogQuery
{
    public function query(array $filters, ?int $clinicId = null): Builder
    {
        $from = Carbon::parse($filters['dari'] ?? today()->subDays(30)->toDateString())->startOfDay();
        $to = Carbon::parse($filters['sampai'] ?? today()->toDateString())->endOfDay();

        return DB::table('clinical_audit_events as events')
            ->leftJoin('users as actors', 'actors.id', '=', 'events.actor_id')
            ->leftJoin('kunjungan', 'kunjungan.id', '=', 'events.kunjungan_id')
            ->leftJoin('poliklinik', 'poliklinik.id', '=', 'kunjungan.poliklinik_id')
            ->leftJoin('poliklinik as actor_clinic', 'actor_clinic.id', '=', 'events.actor_poliklinik_id')
            ->when($clinicId !== null, fn (Builder $query) => $query->where(fn (Builder $scope) => $scope
                ->where('kunjungan.poliklinik_id', $clinicId)
                ->orWhere(fn (Builder $actorEvents) => $actorEvents->whereNull('events.kunjungan_id')
                    ->where('events.actor_poliklinik_id', $clinicId))))
            ->whereBetween('events.occurred_at', [$from, $to])
            ->when($filters['aksi'] ?? null, fn ($query, $action) => $query->where('events.action', $action))
            ->when($filters['q'] ?? null, function (Builder $query, string $search): void {
                $term = trim($search);

                $query->where(fn (Builder $matches) => $matches
                    ->where('kunjungan.no_kunjungan', 'like', '%'.$term.'%')
                    ->orWhere('actors.name', 'like', '%'.$term.'%')
                    ->when(Str::isUuid($term), fn (Builder $matches) => $matches->orWhere('events.request_id', $term)));
            })
            ->select(['events.id', 'events.action', 'events.occurred_at', 'events.metadata', 'events.actor_id', 'events.actor_role', 'events.outcome', 'events.request_id', 'events.route_name', 'events.ip_address', 'events.user_agent', 'actors.name as actor_name', 'kunjungan.no_kunjungan as visit_number'])
            ->selectRaw('COALESCE(poliklinik.nama, actor_clinic.nama) as clinic_name')
            ->latest('events.occurred_at')->latest('events.id');
    }
}
