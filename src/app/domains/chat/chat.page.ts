import { HttpErrorResponse } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, effect, ElementRef, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { catchError, EMPTY, interval, map, startWith, switchMap } from 'rxjs';

import { ChatContact, ChatConversation, ChatMessage, ChatOrganization, ChatService } from '@/app/core/chat/chat.service';
import { formatOrgDate } from '@/app/core/organizations/org-date';
import { I18nService } from '@/app/core/transloco/i18n.service';

const POLL_MS = 8000;

/**
 * Messages: the conversation list, the open thread and the "new message" picker. The open thread is polled every few
 * seconds (a push channel can replace it later); opening a thread marks it read.
 */
@Component({
  selector: 'app-chat-page',
  imports: [FormsModule, MatIconModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <div class="mx-auto flex h-[calc(100dvh-4rem)] max-w-6xl gap-4 px-0 py-0 sm:px-6 sm:py-4 lg:px-8">
        <!-- Conversation list: always on wide screens, only without an open thread on phones -->
        <section class="card flex w-full flex-col overflow-hidden sm:w-80 sm:shrink-0" [class.hidden]="!!activeId()" [class.sm:flex]="true">
          <header class="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h1 class="text-lg font-extrabold">{{ t('chat.title') }}</h1>
            <button type="button" class="btn btn-primary btn-sm" (click)="picker.set(!picker())">
              <mat-icon svgIcon="plus" class="icon-size-4" />{{ t('chat.new') }}
            </button>
          </header>

          @if (picker()) {
            <div class="flex flex-col gap-2 border-b border-line bg-neutral-50 p-3">
              @if (schools().length === 0) {
                <p class="text-sm text-muted">{{ t('chat.noSchools') }}</p>
              } @else {
                @if (schools().length > 1) {
                  <select class="input" [attr.aria-label]="t('chat.school')" [ngModel]="school()" (ngModelChange)="pickSchool($event)">
                    @for (s of schools(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
                  </select>
                }
                <input class="input" type="search" [attr.aria-label]="t('chat.search')" [placeholder]="t('chat.search')" [ngModel]="search()" (ngModelChange)="searchContacts($event)" />
                <ul class="flex max-h-60 flex-col overflow-y-auto">
                  @for (c of contacts(); track c.userId) {
                    <li>
                      <button type="button" class="flex min-h-11 w-full items-center justify-between gap-2 rounded-ui px-2 text-start hover:bg-white" (click)="begin(c)">
                        <span class="truncate font-bold">{{ c.name }}</span>
                        <span class="badge badge-neutral shrink-0">{{ t('chat.role.' + c.role) }}</span>
                      </button>
                    </li>
                  } @empty {
                    <li class="px-2 py-3 text-sm text-muted">{{ t('chat.noContacts') }}</li>
                  }
                </ul>
              }
            </div>
          }

          <ul class="grow overflow-y-auto">
            @for (c of conversations(); track c.id) {
              <li>
                <a [routerLink]="['/chat', c.id]" class="flex flex-col gap-0.5 border-b border-line-soft px-4 py-3 no-underline hover:bg-neutral-50"
                   [class.bg-primary-50]="c.id === activeId()">
                  <span class="flex items-center justify-between gap-2">
                    <span class="truncate font-bold text-ink" [class.font-extrabold]="c.unreadCount > 0">{{ c.otherName }}</span>
                    @if (c.unreadCount > 0) {
                      <span class="min-w-5 rounded-full bg-primary-600 px-1.5 text-center text-xs leading-5 font-extrabold text-white" [attr.aria-label]="t('chat.unread', { count: c.unreadCount })">{{ c.unreadCount }}</span>
                    }
                  </span>
                  <span class="truncate text-xs text-muted">{{ t('chat.role.' + c.otherRole) }} · {{ c.organizationName }}</span>
                  @if (c.lastMessagePreview) {
                    <span class="truncate text-sm text-muted">@if (c.lastMessageMine) { {{ t('chat.mine') }} }{{ c.lastMessagePreview }}</span>
                  }
                </a>
              </li>
            } @empty {
              <li class="px-5 py-10 text-center text-muted">{{ t('chat.empty') }}</li>
            }
          </ul>
        </section>

        <!-- Thread -->
        <section class="card flex min-w-0 grow flex-col overflow-hidden" [class.hidden]="!activeId()" [class.sm:flex]="true">
          @if (current(); as c) {
            <header class="flex items-center gap-2 border-b border-line px-3 py-3">
              <a routerLink="/chat" class="btn-icon sm:hidden" [attr.aria-label]="t('chat.back')"><mat-icon svgIcon="arrow-left" class="icon-size-5 rtl:hidden" /><mat-icon svgIcon="arrow-right" class="icon-size-5 hidden rtl:block" /></a>
              <div class="min-w-0">
                <h2 class="truncate font-extrabold">{{ c.otherName }}</h2>
                <p class="truncate text-xs text-muted">{{ t('chat.role.' + c.otherRole) }} · {{ c.organizationName }}</p>
              </div>
            </header>
            <p class="border-b border-line-soft bg-neutral-50 px-4 py-1.5 text-xs text-muted">{{ t('chat.safety') }}</p>
            <div #log class="flex grow flex-col gap-2 overflow-y-auto p-4" aria-live="polite">
              @for (m of messages(); track m.id) {
                <div class="group flex max-w-[85%] flex-col gap-0.5" [class]="m.mine ? 'self-end items-end' : 'self-start items-start'">
                  @if (m.isHidden) {
                    <p class="rounded-ui border border-dashed border-line px-3 py-2 text-sm text-muted italic">{{ t('chat.hidden') }}</p>
                  } @else {
                    <p dir="auto" class="rounded-ui px-3 py-2 whitespace-pre-line break-words" [class]="m.mine ? 'bg-primary-600 text-white' : 'bg-neutral-100 text-ink'">{{ m.body }}</p>
                  }
                  <span class="flex items-center gap-2 text-xs text-muted">
                    <span dir="ltr">{{ time(m.createdAtUtc) }}</span>
                    @if (!m.mine && !m.isHidden) {
                      <button type="button" class="underline hover:text-danger-700" (click)="report(m)">{{ t('chat.report') }}</button>
                    }
                  </span>
                </div>
              }
            </div>
            @if (suggestNote()) { <p class="px-4 pb-1 text-sm text-muted" role="status">{{ suggestNote() }}</p> }
            @if (error()) { <p class="px-4 pb-1 text-sm text-danger-700" role="alert">{{ error() }}</p> }
            @if (!c.chatOpen) {
              <p class="border-t border-line bg-neutral-50 px-4 py-4 text-center text-sm text-muted" role="status">{{ t('chat.closed', { school: c.organizationName }) }}</p>
            } @else {
            <form class="flex items-end gap-2 border-t border-line p-3" (ngSubmit)="send()">
              <textarea dir="auto" class="input grow resize-none field-sizing-content max-h-48 min-h-11 !py-2.5 leading-6" rows="1" name="body" maxlength="2000" [placeholder]="t('chat.placeholder')" [attr.aria-label]="t('chat.placeholder')"
                        [(ngModel)]="draft" (keydown.enter)="enter($event)"></textarea>
              @if (c.otherRole === 'Student' || c.otherRole === 'Parent') {
                <button type="button" class="btn btn-ghost" [disabled]="suggesting()" (click)="suggest(c)"><mat-icon svgIcon="sparkles" class="icon-size-5" />{{ t(suggesting() ? 'chat.suggesting' : 'chat.suggest') }}</button>
              }
              <button type="submit" class="btn btn-primary" [disabled]="sending() || !draft.trim()"><mat-icon svgIcon="send" class="icon-size-5" />{{ t('chat.send') }}</button>
            </form>
            }
          } @else {
            <p class="m-auto px-6 text-center text-muted">{{ t('chat.pick') }}</p>
          }
        </section>
      </div>
    </ng-container>
  `,
})
export default class ChatPage {
  private chat = inject(ChatService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private transloco = inject(TranslocoService);
  private i18n = inject(I18nService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private log = viewChild<ElementRef<HTMLElement>>('log');

  protected activeId = signal<string | null>(null);
  protected conversations = signal<ChatConversation[]>([]);
  protected current = signal<ChatConversation | null>(null);
  protected messages = signal<ChatMessage[]>([]);
  protected draft = '';
  protected sending = signal(false);
  protected error = signal('');
  protected suggesting = signal(false);
  protected suggestNote = signal('');
  private suggested = '';

  protected picker = signal(false);
  protected schools = signal<ChatOrganization[]>([]);
  protected school = signal('');
  protected search = signal('');
  protected contacts = signal<ChatContact[]>([]);

  constructor() {
    this.route.paramMap.pipe(map(p => p.get('id')), takeUntilDestroyed()).subscribe(id => {
      this.activeId.set(id);
      this.current.set(null);
      this.messages.set([]);
      this.error.set('');
    });

    if (!this.browser) return;

    // The list and the open thread refresh together; the thread asks only for what is newer than what it has.
    toObservable(this.activeId)
      .pipe(
        switchMap(id =>
          interval(POLL_MS).pipe(
            startWith(0),
            switchMap(() => {
              this.loadInbox();
              return id ? this.chat.open(id, this.messages().at(-1)?.createdAtUtc).pipe(catchError(() => EMPTY)) : EMPTY;
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(thread => {
        if (thread.conversation.id !== this.activeId()) return;
        this.current.set(thread.conversation);
        if (thread.messages.length) this.messages.update(all => this.merge(all, thread.messages));
      });

    // Scroll to the newest message whenever one arrives.
    effect(() => {
      this.messages();
      const el = this.log()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });

    this.chat.organizations().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(list => {
      this.schools.set(list);
      if (list[0]) this.pickSchool(list[0].id);
      this.openFromLink(list);
    });
  }

  /** A "Message ..." button elsewhere in the app links here with the school and the person: open (or start) that conversation. */
  private openFromLink(schools: ChatOrganization[]): void {
    const { school, user } = this.route.snapshot.queryParams as { school?: string; user?: string };
    if (!school || !user) return;
    const target = schools.find(s => s.slug === school);
    if (!target) {
      this.error.set(this.transloco.translate('chat.cannot'));
      return;
    }
    this.chat.start(target.id, user).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: c => void this.router.navigate(['/chat', c.id], { replaceUrl: true }),
      error: () => this.error.set(this.transloco.translate('chat.cannot')),
    });
  }

  private merge(all: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
    const byId = new Map(all.map(m => [m.id, m]));
    for (const m of incoming) byId.set(m.id, m);
    return [...byId.values()].sort((a, b) => a.createdAtUtc.localeCompare(b.createdAtUtc));
  }

  private loadInbox(): void {
    this.chat.inbox().pipe(catchError(() => EMPTY)).subscribe(list => this.conversations.set(list));
  }

  protected pickSchool(id: string): void {
    this.school.set(id);
    this.searchContacts('');
  }

  protected searchContacts(term: string): void {
    this.search.set(term);
    if (!this.school()) return;
    this.chat.contacts(this.school(), term).pipe(catchError(() => EMPTY)).subscribe(list => this.contacts.set(list));
  }

  protected begin(contact: ChatContact): void {
    this.chat.start(this.school(), contact.userId).subscribe({
      next: c => {
        this.picker.set(false);
        this.router.navigate(['/chat', c.id]);
      },
      error: () => this.error.set(this.transloco.translate('chat.cannot')),
    });
  }

  protected enter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey || e.isComposing) return; // Shift+Enter is a new line
    e.preventDefault();
    this.send();
  }

  protected send(): void {
    const id = this.activeId();
    const body = this.draft.trim();
    if (!id || !body || this.sending()) return;
    this.sending.set(true);
    this.error.set('');
    this.chat.send(id, body).subscribe({
      next: m => {
        this.draft = '';
        this.sending.set(false);
        this.messages.update(all => this.merge(all, [m]));
        this.loadInbox();
      },
      error: (err: unknown) => {
        this.sending.set(false);
        this.error.set(this.transloco.translate((err as HttpErrorResponse).status === 429 ? 'chat.tooFast' : 'chat.cannot'));
      },
    });
  }

  /** Fills the box with a draft from the teacher's lessons; the teacher edits it and presses send. */
  protected suggest(c: ChatConversation): void {
    this.suggesting.set(true);
    this.suggestNote.set('');
    this.error.set('');
    this.chat.suggestReply(c.organizationSlug, c.id).subscribe({
      next: s => {
        this.suggesting.set(false);
        if (s.status === 'Ready' && s.text) {
          this.draft = s.text;
          this.suggested = s.text;
          this.suggestNote.set(this.transloco.translate('chat.suggestReady', { sources: s.sources.join('، ') }));
        } else {
          // An earlier suggestion the teacher has not touched would look like the answer to this question: remove it. Their own words stay.
          if (this.suggested && this.draft === this.suggested) this.draft = '';
          this.suggested = '';
          this.suggestNote.set(this.transloco.translate('chat.suggest' + s.status));
        }
      },
      error: (err: unknown) => {
        this.suggesting.set(false);
        this.error.set(this.transloco.translate((err as HttpErrorResponse).status === 429 ? 'chat.suggestLimit' : 'chat.cannot'));
      },
    });
  }

  protected report(m: ChatMessage): void {
    const reason = prompt(this.transloco.translate('chat.reportAsk'))?.trim();
    if (!reason) return;
    this.chat.report(m.id, reason).subscribe({
      next: () => alert(this.transloco.translate('chat.reported')),
      error: (err: unknown) => alert(this.transloco.translate((err as HttpErrorResponse).status === 409 ? 'chat.alreadyReported' : 'chat.cannot')),
    });
  }

  protected time(value: string): string {
    return formatOrgDate(value, 'Gregorian', { style: 'datetime', locale: this.i18n.lang() });
  }
}
