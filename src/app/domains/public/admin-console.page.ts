import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { catchError, EMPTY, map, Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { DataRequest, LegalService } from '@/app/core/legal/legal.service';
import { errorMessages } from '@/app/core/utils/api-error.utils';

type PlatformUser = { id: string; userName: string; fullName: string; email: string | null; phone: string | null; locked: boolean; mustChangePassword: boolean; organizations: string[] };
type PlatformOrg = { id: string; name: string; slug: string; type: string; status: 'Active' | 'Suspended' | 'Archived'; countryCode: string };
type AuditRow = { id: string; atUtc: string; action: string; actor: string | null; target: string | null; organization: string | null; details: string | null };
type Tab = 'users' | 'orgs' | 'requests' | 'reviews' | 'payouts' | 'payments' | 'chat' | 'audit';
type ChatReportRow = {
  id: string; messageId: string; organizationName: string; reporterName: string; reason: string; createdAtUtc: string; resolved: boolean; messageHidden: boolean;
  context: { messageId: string; senderName: string; body: string; createdAtUtc: string; isReported: boolean; isHidden: boolean }[];
};
type PaymentRow = {
  id: string; status: string; courseTitle: string; amount: number; currency: string; organizationName: string; organizationSlug: string;
  studentName: string; paidByName: string | null; createdAtUtc: string; completedAtUtc: string | null; refundedAtUtc: string | null; refundReason: string | null;
};
type PayoutRow = {
  payout: { id: string; status: string; amount: number; currency: string; requestedAtUtc: string; processedAtUtc: string | null; transferReference: string | null; rejectionReason: string | null; account: { accountHolder: string; bankName: string; iban: string } };
  organizationName: string;
  organizationSlug: string;
  requestedBy: string;
};
type AdminReview = { id: string; courseTitle: string; userName: string; stars: number; comment: string | null; isHidden: boolean; hiddenReason: string | null; createdAtUtc: string };

const PAGE = 50;

/** Platform admin support console: find users, lock/unlock, temporary passwords, suspend schools, read the audit trail. */
@Component({
  selector: 'app-admin-console',
  imports: [MatIconModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <div class="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8">
        <header class="flex flex-wrap items-center justify-between gap-3">
          <h1 class="page-title">{{ t('console.title') }}</h1>
          <a routerLink="/admin/marketplace" class="btn btn-ghost btn-sm">{{ t('console.toMarketplace') }}</a>
        </header>

        <div class="flex gap-2 overflow-x-auto" role="tablist">
          @for (x of tabs; track x.id) {
            <button type="button" role="tab" class="btn btn-sm" [class.btn-primary]="tab() === x.id" [class.btn-ghost]="tab() !== x.id"
                    [attr.aria-selected]="tab() === x.id" (click)="open(x.id)">{{ t(x.label) }}</button>
          }
        </div>

        @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
        @if (temp(); as r) {
          <div class="alert alert-warning" role="status">
            <p>{{ t('console.tempShown') }}</p>
            <p class="mt-1 font-mono text-lg font-bold" dir="ltr">{{ r.userName }} / {{ r.password }}</p>
            <button type="button" class="btn btn-ghost btn-sm mt-2" (click)="temp.set(null)">{{ t('action.close') }}</button>
          </div>
        }

        @switch (tab()) {
          @case ('users') {
            <form class="flex flex-wrap gap-2" (submit)="$event.preventDefault(); searchUsers()">
              <input class="input min-w-48 flex-1" type="search" [attr.aria-label]="t('console.searchUsers')" [placeholder]="t('console.searchUsers')"
                     [value]="query()" (input)="query.set($any($event.target).value)" />
              <button type="submit" class="btn btn-primary">{{ t('console.search') }}</button>
            </form>
            <section class="card">
              @for (u of users(); track u.id) {
                <div class="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="font-bold break-words">{{ u.fullName || u.userName }} <span class="font-normal text-muted" dir="ltr">{{ u.userName }}</span></p>
                    <p class="text-sm text-muted break-all" dir="ltr">{{ [u.email, u.phone, u.organizations.join(', ')].filter(x => x).join(' · ') }}</p>
                  </div>
                  @if (u.locked) { <span class="badge badge-warning">{{ t('console.locked') }}</span> }
                  <div class="flex w-full flex-wrap gap-2 sm:w-auto">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="resetPassword(u)"><mat-icon svgIcon="key-round" class="icon-size-4" />{{ t('console.resetPassword') }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="toggleLock(u)">{{ u.locked ? t('console.unlock') : t('console.lock') }}</button>
                  </div>
                </div>
              } @empty {
                <p class="px-5 py-8 text-center text-muted">{{ t('console.noUsers') }}</p>
              }
            </section>
          }
          @case ('orgs') {
            <section class="card">
              @for (o of orgs(); track o.id) {
                <div class="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-bold">{{ o.name }}</p>
                    <p class="text-sm text-muted"><span dir="ltr">{{ o.slug }}</span> · {{ o.type }} · {{ o.countryCode }}</p>
                  </div>
                  <span class="badge" [class]="o.status === 'Active' ? 'badge-success' : 'badge-warning'">{{ t('console.status.' + o.status) }}</span>
                  @if (o.status !== 'Archived') {
                    <button type="button" class="btn btn-ghost btn-sm" (click)="toggleOrg(o)">{{ o.status === 'Active' ? t('console.suspend') : t('console.reactivate') }}</button>
                  }
                </div>
              }
            </section>
          }
          @case ('requests') {
            <section class="card">
              @for (r of requests(); track r.id) {
                <div class="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="font-bold"><span dir="ltr">{{ r.userName }}</span> · {{ r.type === 'Export' ? t('legal.requestExportLabel') : t('legal.requestDeleteLabel') }}</p>
                    <p class="text-sm text-muted"><span dir="ltr">{{ formatTime(r.createdAtUtc) }}</span>@if (r.note) { · {{ r.note }} }</p>
                  </div>
                  @if (r.status === 'Open') {
                    @if (r.type === 'Export') {
                      <button type="button" class="btn btn-secondary btn-sm" (click)="downloadData(r)">{{ t('legal.downloadData') }}</button>
                    } @else {
                      <button type="button" class="btn btn-ghost btn-sm text-danger-700" (click)="deleteAccount(r)">{{ t('legal.deleteAccount') }}</button>
                    }
                    <input class="input min-h-10 w-48 text-sm" [attr.aria-label]="t('legal.note')" [placeholder]="t('legal.note')" (input)="requestNote.set($any($event.target).value)" />
                    <button type="button" class="btn btn-primary btn-sm" (click)="handleRequest(r, true)">{{ t('legal.markDone') }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="handleRequest(r, false)">{{ t('legal.reject') }}</button>
                  } @else {
                    <span class="badge badge-neutral">{{ t('legal.request' + r.status) }}</span>
                  }
                </div>
              } @empty {
                <p class="px-5 py-8 text-center text-muted">{{ t('legal.noRequests') }}</p>
              }
            </section>
          }
          @case ('reviews') {
            <section class="card">
              @for (r of reviews(); track r.id) {
                <div class="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="font-bold break-words"><span class="text-warning-700" aria-hidden="true">{{ '★'.repeat(r.stars) }}</span> <span class="sr-only-text">{{ r.stars }} / 5</span> {{ r.courseTitle }}</p>
                    <p class="text-sm text-muted"><span dir="ltr">{{ r.userName }}</span> · <span dir="ltr">{{ formatTime(r.createdAtUtc) }}</span></p>
                    @if (r.comment) { <p class="mt-1 whitespace-pre-line break-words">{{ r.comment }}</p> }
                  </div>
                  @if (r.isHidden) { <span class="badge badge-warning">{{ t('console.reviewHidden') }}</span> }
                  <button type="button" class="btn btn-ghost btn-sm w-full sm:w-auto" (click)="toggleReview(r)">{{ r.isHidden ? t('console.reviewUnhide') : t('console.reviewHide') }}</button>
                </div>
              } @empty {
                <p class="px-5 py-8 text-center text-muted">{{ t('console.noReviews') }}</p>
              }
            </section>
          }
          @case ('payouts') {
            <p class="field-hint">{{ t('console.payoutsHint') }}</p>
            <section class="card">
              @for (p of payouts(); track p.payout.id) {
                <div class="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="font-bold break-words">{{ p.organizationName }} <span class="font-normal text-muted" dir="ltr">{{ p.organizationSlug }}</span></p>
                    <p class="text-lg font-bold tabular-nums" dir="ltr">{{ p.payout.amount.toFixed(2) }} {{ p.payout.currency }}</p>
                    <p class="text-sm text-muted">{{ p.requestedBy }} · <span dir="ltr">{{ formatTime(p.payout.requestedAtUtc) }}</span></p>
                    <p class="mt-1 text-sm break-all">{{ p.payout.account.accountHolder }} · {{ p.payout.account.bankName }} · <span dir="ltr" class="font-mono">{{ p.payout.account.iban }}</span></p>
                    @if (p.payout.transferReference) { <p class="text-sm text-muted">{{ t('console.payoutRef') }}: <span dir="ltr">{{ p.payout.transferReference }}</span></p> }
                    @if (p.payout.rejectionReason) { <p class="text-sm text-muted">{{ p.payout.rejectionReason }}</p> }
                  </div>
                  @if (p.payout.status === 'Requested') {
                    <div class="flex w-full flex-wrap gap-2 sm:w-auto">
                      <button type="button" class="btn btn-primary btn-sm" (click)="markPaid(p)">{{ t('console.payoutPaid') }}</button>
                      <button type="button" class="btn btn-ghost btn-sm text-danger-700" (click)="rejectPayout(p)">{{ t('console.payoutReject') }}</button>
                    </div>
                  } @else {
                    <span class="badge" [class]="p.payout.status === 'Paid' ? 'badge-success' : 'badge-neutral'">{{ t('wallet.status.' + p.payout.status) }}</span>
                  }
                </div>
              } @empty {
                <p class="px-5 py-8 text-center text-muted">{{ t('console.noPayouts') }}</p>
              }
            </section>
          }
          @case ('payments') {
            <p class="field-hint">{{ t('console.paymentsHint') }}</p>
            <form class="flex flex-wrap gap-2" (submit)="$event.preventDefault(); loadPayments()">
              <input class="input max-w-sm" type="search" [value]="paymentSearch()" (input)="paymentSearch.set($any($event.target).value)" [placeholder]="t('console.paymentsSearch')" [attr.aria-label]="t('console.paymentsSearch')" />
              <button type="submit" class="btn btn-secondary btn-sm">{{ t('console.search') }}</button>
            </form>
            <section class="card">
              @for (p of payments(); track p.id) {
                <div class="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                  <div class="min-w-0 flex-1">
                    <p class="font-bold break-words">{{ p.courseTitle }}</p>
                    <p class="text-lg font-bold tabular-nums" dir="ltr">{{ p.amount.toFixed(2) }} {{ p.currency }}</p>
                    <p class="text-sm text-muted">{{ p.studentName }}@if (p.paidByName) { · {{ p.paidByName }} }· {{ p.organizationName }} · <span dir="ltr">{{ formatTime(p.completedAtUtc ?? p.createdAtUtc) }}</span></p>
                    @if (p.refundReason) { <p class="text-sm text-muted">{{ t('console.refundedBecause') }}: {{ p.refundReason }}</p> }
                  </div>
                  @if (p.status === 'Succeeded') {
                    <button type="button" class="btn btn-ghost btn-sm text-danger-700" (click)="refund(p)">{{ t('console.paymentRefund') }}</button>
                  } @else {
                    <span class="badge" [class]="p.status === 'Refunded' ? 'badge-neutral' : 'badge-danger'">{{ t('console.payStatus.' + p.status) }}</span>
                  }
                </div>
              } @empty {
                <p class="px-5 py-8 text-center text-muted">{{ t('console.noPayments') }}</p>
              }
            </section>
          }
          @case ('chat') {
            <p class="field-hint">{{ t('chatAdmin.hint') }}</p>
            <section class="flex flex-col gap-3">
              @for (r of chatReports(); track r.id) {
                <article class="card flex flex-col gap-3 p-4">
                  <p class="text-sm text-muted">{{ r.organizationName }} · {{ t('chatAdmin.by', { name: r.reporterName }) }} · <span dir="ltr">{{ formatTime(r.createdAtUtc) }}</span></p>
                  <p class="font-bold break-words">{{ r.reason }}</p>
                  <ul class="flex flex-col gap-1 rounded-ui bg-neutral-50 p-3 text-sm">
                    @for (l of r.context; track l.messageId) {
                      <li [class.font-extrabold]="l.isReported" [class.text-danger-700]="l.isReported"><span class="text-muted">{{ l.senderName }}:</span> {{ l.body }}</li>
                    }
                  </ul>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" class="btn btn-danger btn-sm" (click)="resolveChatReport(r, true)">{{ t('chatAdmin.hide') }}</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="resolveChatReport(r, false)">{{ t('chatAdmin.keep') }}</button>
                  </div>
                </article>
              } @empty {
                <p class="card px-5 py-8 text-center text-muted">{{ t('chatAdmin.empty') }}</p>
              }
            </section>
          }
          @case ('audit') {
            <form class="flex flex-wrap gap-2" (submit)="$event.preventDefault(); loadAudit(true)">
              <input class="input min-w-40 flex-1" dir="ltr" [attr.aria-label]="t('console.auditFilter')" [placeholder]="t('console.auditFilter')" [value]="auditAction()" (input)="auditAction.set($any($event.target).value)" />
              <input class="input min-w-40 flex-1" dir="ltr" [attr.aria-label]="t('console.auditUser')" [placeholder]="t('console.auditUser')" [value]="auditUser()" (input)="auditUser.set($any($event.target).value)" />
              <button type="submit" class="btn btn-primary">{{ t('console.search') }}</button>
            </form>
            <section class="card overflow-x-auto">
              <table class="table">
                <thead><tr><th>{{ t('console.colWhen') }}</th><th>{{ t('console.colAction') }}</th><th>{{ t('console.colActor') }}</th><th>{{ t('console.colTarget') }}</th><th>{{ t('console.colDetails') }}</th></tr></thead>
                <tbody>
                  @for (a of audit(); track a.id) {
                    <tr>
                      <td class="whitespace-nowrap tabular-nums" dir="ltr">{{ formatTime(a.atUtc) }}</td>
                      <td class="font-mono text-sm" dir="ltr">{{ a.action }}</td>
                      <td dir="ltr">{{ a.actor ?? '—' }}</td>
                      <td dir="ltr">{{ a.target ?? a.organization ?? '—' }}</td>
                      <td>{{ a.details }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="py-8 text-center text-muted">{{ t('console.auditEmpty') }}</td></tr>
                  }
                </tbody>
              </table>
            </section>
            @if (moreAudit()) { <button type="button" class="btn btn-secondary self-center" (click)="loadAudit(false)">{{ t('console.more') }}</button> }
          }
        }
      </div>
    </ng-container>
  `,
})
export default class AdminConsolePage {
  private http = inject(HttpClient);
  private legal = inject(LegalService);
  private transloco = inject(TranslocoService);
  private api = environment.apiUrl;

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'users', label: 'console.tabUsers' },
    { id: 'orgs', label: 'console.tabOrgs' },
    { id: 'requests', label: 'legal.requestsTab' },
    { id: 'reviews', label: 'console.tabReviews' },
    { id: 'payouts', label: 'console.tabPayouts' },
    { id: 'payments', label: 'console.tabPayments' },
    { id: 'chat', label: 'chatAdmin.tab' },
    { id: 'audit', label: 'console.tabAudit' },
  ];
  protected tab = signal<Tab>('users');
  protected error = signal<string | null>(null);
  protected temp = signal<{ userName: string; password: string } | null>(null);

  protected query = signal('');
  protected users = signal<PlatformUser[]>([]);
  protected orgs = signal<PlatformOrg[]>([]);
  protected audit = signal<AuditRow[]>([]);
  protected requests = signal<DataRequest[]>([]);
  protected reviews = signal<AdminReview[]>([]);
  protected payouts = signal<PayoutRow[]>([]);
  protected payments = signal<PaymentRow[]>([]);
  protected chatReports = signal<ChatReportRow[]>([]);
  protected paymentSearch = signal('');
  protected requestNote = signal('');
  protected auditAction = signal('');
  protected auditUser = signal('');
  protected moreAudit = signal(false);

  constructor() {
    this.searchUsers();
  }

  protected open(tab: Tab): void {
    this.tab.set(tab);
    this.error.set(null);
    if (tab === 'orgs') this.loadOrgs();
    if (tab === 'audit') this.loadAudit(true);
    if (tab === 'requests') this.loadRequests();
    if (tab === 'reviews') this.loadReviews();
    if (tab === 'payouts') this.loadPayouts();
    if (tab === 'payments') this.loadPayments();
    if (tab === 'chat') this.loadChatReports();
  }

  protected searchUsers(): void {
    this.get<PlatformUser[]>(`/platform/users?q=${encodeURIComponent(this.query().trim())}`).subscribe(r => this.users.set(r));
  }

  protected loadOrgs(): void {
    this.get<PlatformOrg[]>('/platform/organizations').subscribe(r => this.orgs.set(r));
  }

  protected loadAudit(reset: boolean): void {
    const skip = reset ? 0 : this.audit().length;
    const qs = `skip=${skip}&take=${PAGE}&action=${encodeURIComponent(this.auditAction().trim())}&user=${encodeURIComponent(this.auditUser().trim())}`;
    this.get<AuditRow[]>(`/platform/audit?${qs}`).subscribe(rows => {
      this.audit.set(reset ? rows : [...this.audit(), ...rows]);
      this.moreAudit.set(rows.length === PAGE);
    });
  }

  protected loadRequests(): void {
    this.legal.allRequests('').subscribe({ next: r => this.requests.set(r), error: (err: unknown) => this.error.set(errorMessages(err, 'Error').join(' ')) });
  }

  protected loadReviews(): void {
    this.get<AdminReview[]>('/platform/marketplace/reviews?take=50').subscribe(r => this.reviews.set(r));
  }

  protected loadPayouts(): void {
    this.get<PayoutRow[]>('/platform/payouts').subscribe(r => this.payouts.set(r));
  }

  protected loadChatReports(): void {
    this.get<ChatReportRow[]>('/platform/chat/reports?openOnly=true').subscribe(r => this.chatReports.set(r));
  }

  protected resolveChatReport(report: ChatReportRow, hideMessage: boolean): void {
    this.postBody(`/platform/chat/reports/${report.id}/resolve`, { hideMessage }).subscribe(() => this.loadChatReports());
  }

  protected loadPayments(): void {
    this.get<PaymentRow[]>(`/platform/payments?search=${encodeURIComponent(this.paymentSearch().trim())}`).subscribe(r => this.payments.set(r));
  }

  protected refund(p: PaymentRow): void {
    const reason = prompt(this.transloco.translate('console.paymentAskReason', { amount: p.amount.toFixed(2), currency: p.currency, name: p.studentName, course: p.courseTitle }))?.trim();
    if (!reason) return;
    this.postBody(`/platform/payments/${p.id}/refund`, { reason }).subscribe(() => this.loadPayments());
  }

  protected markPaid(p: PayoutRow): void {
    const reference = prompt(this.transloco.translate('console.payoutAskRef', { amount: p.payout.amount.toFixed(2), currency: p.payout.currency, name: p.organizationName }))?.trim();
    if (!reference) return;
    this.postBody(`/platform/payouts/${p.payout.id}/paid`, { transferReference: reference }).subscribe(() => this.loadPayouts());
  }

  protected rejectPayout(p: PayoutRow): void {
    const reason = prompt(this.transloco.translate('console.payoutAskReason', { name: p.organizationName }))?.trim();
    if (!reason) return;
    this.postBody(`/platform/payouts/${p.payout.id}/reject`, { reason }).subscribe(() => this.loadPayouts());
  }

  protected toggleReview(review: AdminReview): void {
    this.post(`/platform/marketplace/reviews/${review.id}/${review.isHidden ? 'unhide' : 'hide'}`).subscribe(() => this.loadReviews());
  }

  protected downloadData(request: DataRequest): void {
    this.legal.downloadData(request.userId).subscribe({ error: (err: unknown) => this.error.set(errorMessages(err, 'Error').join(' ')) });
  }

  protected deleteAccount(request: DataRequest): void {
    if (!confirm(this.transloco.translate('legal.confirmDeleteAccount', { name: request.userName ?? '' }))) return;
    this.legal.deleteAccount(request.userId).subscribe({
      next: () => this.legal.handle(request.id, true, this.requestNote().trim() || null).subscribe({ next: () => this.loadRequests() }),
      error: (err: unknown) => this.error.set(errorMessages(err, 'Error').join(' ')),
    });
  }

  protected handleRequest(request: DataRequest, completed: boolean): void {
    const note = this.requestNote().trim() || null;
    this.requestNote.set('');
    this.legal.handle(request.id, completed, note).subscribe({ next: () => this.loadRequests(), error: (err: unknown) => this.error.set(errorMessages(err, 'Error').join(' ')) });
  }

  protected formatTime(iso: string): string {
    return new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
  }

  protected toggleLock(user: PlatformUser): void {
    const name = user.fullName || user.userName;
    if (!user.locked && !confirm(this.transloco.translate('console.confirmLock', { name }))) return;
    this.post(`/platform/users/${user.id}/${user.locked ? 'unlock' : 'lock'}`).subscribe(() => this.searchUsers());
  }

  protected resetPassword(user: PlatformUser): void {
    if (!confirm(this.transloco.translate('console.confirmReset', { name: user.fullName || user.userName }))) return;
    this.post<{ userName: string; temporaryPassword: string }>(`/platform/users/${user.id}/reset-password`)
      .subscribe(r => this.temp.set({ userName: r.userName, password: r.temporaryPassword }));
  }

  protected toggleOrg(org: PlatformOrg): void {
    const suspending = org.status === 'Active';
    if (suspending && !confirm(this.transloco.translate('console.confirmSuspend', { name: org.name }))) return;
    this.post(`/platform/organizations/${org.slug}/${suspending ? 'suspend' : 'reactivate'}`).subscribe(() => this.loadOrgs());
  }

  private get<T>(path: string) {
    this.error.set(null);
    return this.http.get<{ data: T }>(`${this.api}${path}`).pipe(map(r => r.data), this.fail<T>());
  }

  private post<T = unknown>(path: string) {
    this.error.set(null);
    return this.http.post<{ data: T }>(`${this.api}${path}`, {}).pipe(map(r => r.data), this.fail<T>());
  }

  private postBody<T = unknown>(path: string, body: object) {
    this.error.set(null);
    return this.http.post<{ data: T }>(`${this.api}${path}`, body).pipe(map(r => r.data), this.fail<T>());
  }

  private fail<T>() {
    return catchError<T, Observable<never>>((err: unknown) => {
      this.error.set(errorMessages(err, 'Error').join(' '));
      return EMPTY;
    });
  }
}
