import { rememberNotificationKeys } from './notification-history';

export interface QueueNotification {
    id: string;
    key: string;
    storageKey: string;
    url: string;
    title: string;
    description: string;
    actionLabel: string;
    level: 'info' | 'warning';
}

export function notificationTargetIsOpen(currentUrl: string, targetUrl: string, origin: string): boolean {
    try {
        const current = new URL(currentUrl, origin);
        const target = new URL(targetUrl, origin);
        return current.pathname === target.pathname && (!target.search || current.search === target.search);
    } catch {
        return currentUrl.split(/[?#]/, 1)[0] === targetUrl.split(/[?#]/, 1)[0];
    }
}

function wasShown(storage: Pick<Storage, 'getItem'>, item: QueueNotification): boolean {
    try {
        const remembered = JSON.parse(storage.getItem(item.storageKey) ?? '[]');
        return Array.isArray(remembered) && remembered.includes(item.key);
    } catch {
        return false;
    }
}

/** Delivers actionable queue notices one at a time and remembers only notices actually shown. */
export class StaggeredNotificationQueue {
    private scope = '';
    private pending: QueueNotification[] = [];
    private shown = new Set<string>();
    private timer: ReturnType<typeof setTimeout> | null = null;
    private lastShownAt = 0;
    private notBefore = 0;

    constructor(
        private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
        private readonly show: (item: QueueNotification) => void,
        private readonly isRelevant: (item: QueueNotification) => boolean,
        private readonly intervalMs = 2500,
        private readonly now: () => number = Date.now,
        private readonly isVisible: () => boolean = () => true,
        private readonly dismiss: (id: string) => void = () => {},
    ) {}

    replace(scope: string, items: QueueNotification[]): void {
        if (scope !== this.scope) {
            this.cancelTimer();
            this.dismissShown();
            this.scope = scope;
            this.pending = [];
            this.lastShownAt = 0;
            this.notBefore = 0;
        }

        const current = new Map(items.map((item) => [item.id, item]));
        this.pending = this.pending.filter((item) => current.has(item.id))
            .map((item) => current.get(item.id)!);
        const queued = new Set(this.pending.map((item) => item.id));
        for (const item of items) {
            if (queued.has(item.id) || this.shown.has(item.id) || wasShown(this.storage, item)) continue;
            this.pending.push(item);
            queued.add(item.id);
        }
        this.schedule();
    }

    dispose(): void {
        this.cancelTimer();
        this.dismissShown();
        this.pending = [];
    }

    defer(milliseconds: number): void {
        this.notBefore = Math.max(this.notBefore, this.now() + milliseconds);
        this.cancelTimer();
        this.schedule();
    }

    private dismissShown(): void {
        for (const id of this.shown) this.dismiss(id);
        this.shown.clear();
    }

    private cancelTimer(): void {
        if (this.timer !== null) clearTimeout(this.timer);
        this.timer = null;
    }

    private schedule(): void {
        if (this.timer !== null || !this.pending.length) return;
        const elapsed = this.now() - this.lastShownAt;
        this.timer = setTimeout(() => this.deliver(), Math.max(0, this.intervalMs - elapsed, this.notBefore - this.now()));
    }

    private deliver(): void {
        this.timer = null;
        if (!this.isVisible()) {
            this.timer = setTimeout(() => this.deliver(), this.intervalMs);
            return;
        }
        while (this.pending.length) {
            const item = this.pending.shift()!;
            if (this.shown.has(item.id) || wasShown(this.storage, item) || !this.isRelevant(item)) continue;
            this.show(item);
            this.shown.add(item.id);
            rememberNotificationKeys(this.storage, item.storageKey, [item.key]);
            this.lastShownAt = this.now();
            break;
        }
        this.schedule();
    }
}
