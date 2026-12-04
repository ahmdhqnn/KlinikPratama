import { AdminContactDialog, type SupportContact, type SupportTopic } from '@/components/auth/support-contact';
import { ClinicBrand } from '@/components/clinic-brand';
import { identityPlaceholders } from '@/lib/form-placeholders';
import { Head, useForm, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Eye,
    EyeOff,
    LockKeyhole,
    Mail,
    ShieldCheck,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ThemeToggle } from '@/components/ui/theme-toggle';

const slides = [
    { image: '/images/login/rekam-medis.webp', title: 'Rekam medis elektronik', description: 'Telusuri riwayat kesehatan dan hasil pemeriksaan pasien dalam setiap kunjungan.' },
    { image: '/images/login/odontogram.webp', title: 'Odontogram kunjungan', description: 'Lihat temuan per gigi dan permukaan untuk mendukung pemeriksaan dan pencatatan tindakan.' },
    { image: '/images/login/farmasi.webp', title: 'Pelayanan farmasi', description: 'Tinjau resep dokter dan catat penyerahan obat kepada pasien.' },
];

/** Ambient light behind the glass frame; purely decorative. */
function AmbientLight() {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden sm:block">
            <div className="absolute -left-40 -top-40 size-[36rem] rounded-full bg-neutral-400/30 blur-[120px] motion-safe:animate-login-drift dark:bg-white/[0.06]" />
            <div className="absolute -bottom-48 -right-40 size-[38rem] rounded-full bg-neutral-400/25 blur-[120px] motion-safe:animate-login-drift motion-safe:[animation-delay:-9s] dark:bg-white/[0.05]" />
            <div className="absolute left-1/2 top-1/4 size-[28rem] -translate-x-1/2 rounded-full bg-white/90 blur-[120px] dark:bg-white/[0.03]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.04)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)]" />
        </div>
    );
}

function LoginShowcase() {
    const [index, setIndex] = useState(0);
    const slide = slides[index];

    return (
        <section aria-label="Fitur rekam medis elektronik" className="relative isolate hidden min-w-0 flex-col overflow-hidden bg-inverse p-8 text-on-inverse lg:flex xl:p-10">
            {/* Light layers: blurred glows the transparent artwork is lit by. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute -left-28 top-[14%] size-96 rounded-full bg-white/[0.14] blur-[96px] motion-safe:animate-login-drift" />
                <div className="absolute -right-20 top-[4%] size-80 rounded-full bg-neutral-400/25 blur-[96px] motion-safe:animate-login-drift motion-safe:[animation-delay:-6s]" />
                <div className="absolute bottom-[18%] left-1/3 size-80 rounded-full bg-white/[0.08] blur-[110px] motion-safe:animate-login-drift motion-safe:[animation-delay:-12s]" />
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgb(255_255_255/0.08),transparent_60%)]" />
                <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_75%)]" />
                <div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-inverse via-inverse/70 to-transparent" />
            </div>
            {/* Glass edge highlight and the light seam where both panels meet. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 shadow-[inset_0_1px_0_rgb(255_255_255/0.1),inset_0_0_0_1px_rgb(255_255_255/0.04)]" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-px bg-linear-to-b from-transparent via-white/35 to-transparent" />

            <ClinicBrand inverse />

            <div className="relative my-6 min-h-56 flex-1" aria-hidden="true">
                <div className="absolute left-1/2 top-1/2 aspect-square h-[85%] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.2),rgb(255_255_255/0.06)_45%,transparent_70%)] blur-2xl" />
                {/* Screen blending drops the artwork's dark backdrop so only the glass object remains. */}
                <div className="absolute inset-0 mix-blend-screen motion-safe:animate-login-float">
                    <img
                        key={slide.image}
                        alt=""
                        src={slide.image}
                        className="absolute inset-0 m-auto aspect-square h-auto max-h-full w-auto max-w-full object-contain brightness-110 contrast-125 [mask-image:radial-gradient(closest-side,black_60%,transparent_100%)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-700"
                    />
                </div>
            </div>

            <div aria-live="polite" aria-atomic="true" className="min-h-24">
                <h2 className="text-3xl font-semibold tracking-tight text-balance xl:text-4xl">{slide.title}</h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-on-inverse/70">{slide.description}</p>
            </div>

            <div className="mt-6 flex items-center justify-between">
                <div className="flex">
                    {slides.map((item, position) => (
                        <button key={item.image} type="button" aria-label={item.title} aria-current={position === index ? 'true' : undefined} onClick={() => setIndex(position)} className="group grid h-10 min-w-7 place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-on-inverse/60">
                            <span className={`h-1.5 rounded-full transition-all duration-300 ${position === index ? 'w-6 bg-on-inverse' : 'w-1.5 bg-on-inverse/40 group-hover:bg-on-inverse/70'}`} />
                        </button>
                    ))}
                </div>
                <div className="flex gap-2">
                    {[{ delta: -1, label: 'Slide sebelumnya', Icon: ChevronLeft }, { delta: 1, label: 'Slide berikutnya', Icon: ChevronRight }].map(({ delta, label, Icon }) => (
                        <Button key={label} type="button" variant="ghost" size="icon" aria-label={label} className="rounded-full border border-white/15 bg-white/[0.06] text-on-inverse backdrop-blur-md hover:bg-white/15 hover:text-on-inverse focus-visible:ring-on-inverse/60 focus-visible:ring-offset-inverse" onClick={() => setIndex((current) => (current + slides.length + delta) % slides.length)}>
                            <Icon aria-hidden="true" />
                        </Button>
                    ))}
                </div>
            </div>
        </section>
    );
}

interface LoginForm {
    email: string;
    password: string;
}

const fallbackContact: SupportContact = { name: 'Klinik Pratama', phone: null, email: null, address: null, website: null };

export default function LoginPage({ email = '', supportContact = fallbackContact }: { email?: string; supportContact?: SupportContact }) {
    const form = useForm<LoginForm>({ email, password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [support, setSupport] = useState<{ open: boolean; topic: SupportTopic }>({ open: false, topic: 'lainnya' });

    function submit(event: FormEvent<HTMLFormElement>): void {
        event.preventDefault();
        form.post('/login', { onFinish: () => form.reset('password') });
    }

    const authErrorMessage = usePage<{ errors: Record<string, string> }>().props.errors?.credentials;

    return (
        <>
            <Head title="Masuk" />
            <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-canvas sm:p-5 lg:p-8">
                <AmbientLight />

                {/* Back card: frosted glass frame that the main card rests on. */}
                <div className="w-full max-w-[84rem] sm:rounded-[2.5rem] sm:border sm:border-white/75 sm:bg-white/50 sm:p-4 sm:shadow-[0_40px_100px_-30px_rgb(10_10_10/0.28),inset_0_1px_0_rgb(255_255_255/0.9)] sm:ring-1 sm:ring-neutral-950/5 sm:backdrop-blur-2xl lg:p-5 sm:dark:border-white/10 sm:dark:bg-white/[0.04] sm:dark:shadow-[0_40px_100px_-30px_rgb(0_0_0/0.8),inset_0_1px_0_rgb(255_255_255/0.06)] sm:dark:ring-white/5">
                    {/* Front card */}
                    <div className="grid overflow-hidden bg-surface sm:rounded-[1.625rem] sm:shadow-[0_1px_2px_rgb(10_10_10/0.05),0_16px_40px_-16px_rgb(10_10_10/0.2)] sm:ring-1 sm:ring-neutral-950/[0.06] sm:dark:ring-white/[0.08] lg:min-h-[min(47rem,calc(100dvh-6.5rem))] lg:grid-cols-[1fr_1.04fr]">
                        <LoginShowcase />
                        <section className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-6 py-20 sm:min-h-[38rem] sm:px-10 lg:min-h-0">
                            <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 -z-10 size-80 rounded-full bg-neutral-400/15 blur-3xl dark:bg-white/[0.04]" />
                            <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-24 -z-10 size-72 rounded-full bg-neutral-400/10 blur-3xl dark:bg-white/[0.03]" />
                            <ThemeToggle className="absolute right-5 top-5 rounded-full border border-neutral-200 bg-surface/80 backdrop-blur sm:right-6 sm:top-6" />

                            <div className="w-full max-w-sm">
                                <div className="mb-8 lg:hidden">
                                    <ClinicBrand />
                                </div>
                                <div className="mb-8">
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-semibold text-neutral-700">
                                        <ShieldCheck aria-hidden="true" className="size-3.5" />
                                        Portal staf
                                    </span>
                                    <h1 className="mt-4 text-3xl font-semibold tracking-tight text-neutral-950">Selamat datang kembali</h1>
                                    <p className="mt-2 text-sm leading-6 text-neutral-500">Masuk untuk melanjutkan pekerjaan Anda di klinik.</p>
                                </div>

                                <form className="space-y-5" onSubmit={submit}>
                                    {authErrorMessage && (
                                        <Alert variant="destructive" data-validation-summary tabIndex={-1}>
                                            <AlertCircle className="size-4" />
                                            <AlertTitle>Tidak dapat masuk</AlertTitle>
                                            <AlertDescription className="mt-1">
                                                {authErrorMessage}
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                    <Field error={form.errors.email} htmlFor="email" label="Email">
                                        <div className="relative">
                                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
                                            <Input
                                                autoComplete="username"
                                                className="h-11 pl-10"
                                                id="email"
                                                name="email"
                                                onChange={(event) => form.setData('email', event.target.value)}
                                                placeholder={identityPlaceholders.email}
                                                required
                                                type="email"
                                                value={form.data.email}
                                            />
                                        </div>
                                    </Field>

                                    <Field error={form.errors.password} htmlFor="password" label="Kata sandi">
                                        <div className="relative">
                                            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
                                            <Input
                                                autoComplete="current-password"
                                                className="h-11 pl-10 pr-12"
                                                data-password-toggle
                                                id="password"
                                                name="password"
                                                onChange={(event) => form.setData('password', event.target.value)}
                                                placeholder="Masukkan kata sandi akun Anda"
                                                required
                                                type={showPassword ? 'text' : 'password'}
                                                value={form.data.password}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword((visible) => !visible)}
                                                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-2 focus-visible:outline-neutral-500"
                                                title={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                                                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                                            >
                                                {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                                            </button>
                                        </div>
                                    </Field>

                                    <div className="flex justify-end">
                                        <button type="button" aria-haspopup="dialog" onClick={() => setSupport({ open: true, topic: 'lupa-sandi' })} className="rounded-sm text-xs font-medium text-neutral-700 underline-offset-4 hover:text-neutral-950 hover:underline focus-visible:outline-2 focus-visible:outline-neutral-500">Lupa kata sandi?</button>
                                    </div>

                                    <Button className="h-11 w-full shadow-[0_10px_24px_-12px_rgb(0_0_0/0.6)]" disabled={form.processing} size="lg" type="submit">
                                        {form.processing ? 'Memeriksa akses…' : 'Masuk ke sistem'}
                                        <ArrowRight className="size-4" />
                                    </Button>
                                </form>

                                <div className="mt-8 flex items-center gap-3 text-xs text-neutral-500" aria-hidden="true">
                                    <span className="h-px flex-1 bg-neutral-200" />
                                    Akses terbatas
                                    <span className="h-px flex-1 bg-neutral-200" />
                                </div>
                                <p className="mt-4 text-center text-xs leading-5 text-neutral-500">
                                    Hanya untuk staf klinik dengan akun aktif. Belum punya akun?{' '}
                                    <button type="button" aria-haspopup="dialog" onClick={() => setSupport({ open: true, topic: 'akun-baru' })} className="rounded-sm font-semibold text-neutral-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-neutral-500">Hubungi administrator</button>
                                </p>
                            </div>
                        </section>
                    </div>
                </div>
            </main>
            <AdminContactDialog
                accountEmail={form.data.email}
                contact={supportContact}
                onOpenChange={(open) => setSupport((current) => ({ ...current, open }))}
                open={support.open}
                topic={support.topic}
            />
        </>
    );
}
