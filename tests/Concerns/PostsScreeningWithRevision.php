<?php

namespace Tests\Concerns;

use App\Models\Kunjungan;
use Illuminate\Testing\TestResponse;

/** Mirrors the revision token included by the nurse screening form. */
trait PostsScreeningWithRevision
{
    public function post($uri, array $data = [], array $headers = []): TestResponse
    {
        $screeningStore = preg_match('~/pelayanan/screening/(\d+)$~', $uri, $matches)
            || preg_match('~/pelayanan/kunjungan/(\d+)/screening$~', $uri, $matches);
        if ($screeningStore && ! array_key_exists('screening_revision', $data)) {
            $data['screening_revision'] = Kunjungan::find((int) $matches[1])?->screening?->revisionToken() ?? 'new';
        }

        return parent::post($uri, $data, $headers);
    }
}
