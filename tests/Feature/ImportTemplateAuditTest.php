<?php

namespace Tests\Feature;

use App\Exports\KepesertaanTemplateExport;
use App\Exports\ObatTemplateExport;
use App\Exports\ProcedureConsentTemplateWorkbook;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Style\NumberFormat;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ImportTemplateAuditTest extends TestCase
{
    use RefreshDatabase;

    public function test_every_import_template_has_matching_columns_blank_data_and_an_indonesian_guide(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        foreach ([
            'master.obat.template' => (new ObatTemplateExport)->headings(),
            'kepesertaan.template' => (new KepesertaanTemplateExport)->headings(),
            'master.consent-templates.template' => (new ProcedureConsentTemplateWorkbook)->headings(),
            'master.terminologi.template' => ['code', 'display', 'code_type'],
        ] as $route => $headings) {
            $download = $this->get(route($route))->assertDownload();
            $book = IOFactory::load($download->baseResponse->getFile()->getPathname());
            $this->assertSame(['Data', 'Panduan'], $book->getSheetNames());
            $this->assertSame([$headings], $book->getSheet(0)->toArray());
            $this->assertSame($headings, array_column(array_slice($book->getSheet(1)->toArray(), 3), 0));
            $this->assertSame('A2', $book->getSheet(0)->getFreezePane());
            $this->assertSame(NumberFormat::FORMAT_TEXT, $book->getCellXfByIndex($book->getSheet(0)->getColumnDimension('A')->getXfIndex())->getNumberFormat()->getFormatCode());
            $book->disconnectWorksheets();
        }
    }

    public function test_medicine_template_imports_only_data_and_preserves_text_codes(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $download = $this->get(route('master.obat.template'))->assertDownload();
        $book = IOFactory::load($download->baseResponse->getFile()->getPathname());
        $book->getSheet(0)->fromArray(['000123', '000456', 'Item uji template', 'Boks', 'Tablet', 10, 5, 'obat', 'Indikasi uji', 'Kandungan uji'], null, 'A2');
        $path = tempnam(sys_get_temp_dir(), 'template-audit-');
        try {
            (new Xlsx($book))->save($path);
            $response = $this->post(route('master.obat.import'), ['file' => new UploadedFile($path, 'template.xlsx', test: true)]);
            $response->assertRedirect()->assertSessionHasNoErrors();
            $response->assertSessionHas('success')->assertSessionMissing('error');
            $this->assertDatabaseHas('obat', ['kode' => '000123', 'kode_kfa' => '000456', 'nama' => 'Item uji template', 'stok' => 0]);
            $this->assertDatabaseCount('obat', 1);
        } finally {
            @unlink($path);
            $book->disconnectWorksheets();
        }
    }

    #[TestWith(['alkes', 5])]
    #[TestWith(['obat', 1.5])]
    public function test_invalid_medicine_rows_roll_back_the_whole_workbook(string $type, int|float $minimum): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $download = $this->get(route('master.obat.template'))->assertDownload();
        $book = IOFactory::load($download->baseResponse->getFile()->getPathname());
        $book->getSheet(0)->fromArray([
            ['000123', '', 'Item valid', 'Boks', 'Tablet', 10, 5, 'obat'],
            ['000124', '', 'Item tidak valid', 'Boks', 'Tablet', 10, $minimum, $type],
        ], null, 'A2');
        $path = tempnam(sys_get_temp_dir(), 'template-invalid-');
        try {
            (new Xlsx($book))->save($path);
            $this->post(route('master.obat.import'), ['file' => new UploadedFile($path, 'template.xlsx', test: true)])
                ->assertSessionHas('error')->assertSessionMissing('success');
            $this->assertDatabaseCount('obat', 0);
        } finally {
            @unlink($path);
            $book->disconnectWorksheets();
        }
    }

    public function test_empty_medicine_template_reports_that_data_must_be_entered(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $download = $this->get(route('master.obat.template'))->assertDownload();
        $this->post(route('master.obat.import'), ['file' => new UploadedFile($download->baseResponse->getFile()->getPathname(), 'template.xlsx', test: true)])
            ->assertSessionHas('error', 'Berkas belum berisi data obat/BHP. Isi lembar Data mulai baris 2 pada template.')
            ->assertSessionMissing('success');
        $this->assertDatabaseCount('obat', 0);
    }
}
