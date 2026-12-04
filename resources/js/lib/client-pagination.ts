import type { PaginationData } from '@/components/dashboard/pagination';

export function paginateItems<T>(items: T[], page: number, perPage = 10): PaginationData & { items: T[] } {
    const safePerPage = Math.max(1, perPage);
    const lastPage = Math.max(1, Math.ceil(items.length / safePerPage));
    const currentPage = Math.min(Math.max(1, page), lastPage);
    const start = (currentPage - 1) * safePerPage;

    return {
        items: items.slice(start, start + safePerPage),
        currentPage,
        lastPage,
        from: items.length > 0 ? start + 1 : null,
        to: items.length > 0 ? Math.min(start + safePerPage, items.length) : null,
        total: items.length,
        previousUrl: null,
        nextUrl: null,
    };
}

type RawPaginatorLike<T> = {
    data: T[];
    currentPage?: number;
    lastPage?: number;
    from?: number | null;
    to?: number | null;
    total?: number;
    previousUrl?: string | null;
    nextUrl?: string | null;
    current_page?: number;
    last_page?: number;
    prev_page_url?: string | null;
    next_page_url?: string | null;
};

export function normalizePaginator<T>(
    source: T[] | RawPaginatorLike<T>,
    clientPage = 1,
    perPage = 10,
): { items: T[]; pagination: PaginationData; isClient: boolean } {
    if (Array.isArray(source)) {
        const sliced = paginateItems(source, clientPage, perPage);
        return { items: sliced.items, pagination: sliced, isClient: true };
    }

    const total = source.total ?? source.data.length;
    const lastPage = source.lastPage ?? source.last_page ?? Math.max(1, Math.ceil(total / Math.max(1, perPage)));
    const currentPage = source.currentPage ?? source.current_page ?? 1;
    const hasServerMeta = source.lastPage !== undefined || source.last_page !== undefined || source.next_page_url !== undefined || source.previousUrl !== undefined;

    if (!hasServerMeta) {
        const sliced = paginateItems(source.data, clientPage, perPage);
        return { items: sliced.items, pagination: sliced, isClient: true };
    }

    return {
        items: source.data,
        pagination: {
            currentPage,
            lastPage,
            from: source.from ?? (source.data.length > 0 ? 1 : null),
            to: source.to ?? (source.data.length > 0 ? source.data.length : null),
            total,
            previousUrl: source.previousUrl ?? source.prev_page_url ?? null,
            nextUrl: source.nextUrl ?? source.next_page_url ?? null,
        },
        isClient: false,
    };
}
