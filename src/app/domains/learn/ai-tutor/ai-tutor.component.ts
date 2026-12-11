import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';

import { AiAnswer, AiStatus, AiTutorService } from '@/app/core/learning/ai-tutor.service';

type Turn = { role: 'me' | 'tutor'; text: string; answer?: AiAnswer; rated?: boolean | null; note?: 'refused' | 'limit' | 'busy' };

/**
 * Al-Musa'id: a floating helper in the course player. It is only drawn when the teacher turned it on and the course
 * has lesson text to read; a 403 mid-conversation (switched off) closes it quietly.
 */
@Component({
  selector: 'app-ai-tutor',
  imports: [FormsModule, MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (status()?.available) {
        <div class="fixed bottom-4 end-4 z-40 flex flex-col items-end gap-2">
          @if (open()) {
            <section class="card flex h-[min(32rem,75dvh)] w-[min(24rem,calc(100vw-2rem))] flex-col shadow-xl" role="dialog" [attr.aria-label]="t('aiTutor.name')">
              <header class="flex items-center gap-2 border-b border-line px-4 py-3">
                <mat-icon svgIcon="sparkles" class="icon-size-5 text-primary-600" />
                <h2 class="grow font-extrabold">{{ t('aiTutor.name') }}</h2>
                <span class="text-xs text-muted tabular-nums">{{ t('aiTutor.left', { count: status()!.remainingToday }) }}</span>
                <button type="button" class="btn-icon" [attr.aria-label]="t('aiTutor.close')" (click)="open.set(false)"><mat-icon svgIcon="x" class="icon-size-5" /></button>
              </header>
              <div #log class="flex grow flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
                <p class="rounded-ui bg-neutral-50 p-3 text-sm">{{ status()!.welcomeMessage || t('aiTutor.welcome') }}</p>
                @for (turn of turns(); track $index) {
                  @if (turn.role === 'me') {
                    <p class="self-end rounded-ui bg-primary-600 px-3 py-2 text-sm text-white">{{ turn.text }}</p>
                  } @else {
                    <div class="flex flex-col gap-2 self-start rounded-ui border border-line p-3 text-sm">
                      @if (turn.note) { <p>{{ t('aiTutor.' + turn.note) }}</p> } @else { <p class="whitespace-pre-line">{{ turn.text }}</p> }
                      @if (turn.answer && turn.answer.sources.length) {
                        <p class="text-xs text-muted">{{ t('aiTutor.source') }}: {{ sourceNames(turn.answer) }}</p>
                      }
                      @if (turn.answer && !turn.answer.refused) {
                        <div class="flex items-center gap-1">
                          <button type="button" class="btn-icon" [attr.aria-label]="t('aiTutor.helpful')" [class.text-primary-600]="turn.rated === true" (click)="rate(turn, true)"><mat-icon svgIcon="thumbs-up" class="icon-size-4" /></button>
                          <button type="button" class="btn-icon" [attr.aria-label]="t('aiTutor.notHelpful')" [class.text-danger-700]="turn.rated === false" (click)="rate(turn, false)"><mat-icon svgIcon="thumbs-down" class="icon-size-4" /></button>
                        </div>
                      }
                    </div>
                  }
                }
                @if (busy()) { <p class="text-sm text-muted">{{ t('aiTutor.thinking') }}</p> }
              </div>
              <form class="flex gap-2 border-t border-line p-3" (ngSubmit)="send()">
                <input class="input grow" name="q" [(ngModel)]="question" maxlength="500" autocomplete="off" [placeholder]="t('aiTutor.placeholder')" [attr.aria-label]="t('aiTutor.placeholder')" />
                <button type="submit" class="btn btn-primary" [disabled]="busy() || question.trim().length < 5">{{ t('aiTutor.send') }}</button>
              </form>
            </section>
          }
          <button type="button" class="btn btn-primary shadow-lg" [attr.aria-expanded]="open()" (click)="open.set(!open())">
            <mat-icon svgIcon="sparkles" class="icon-size-5" />{{ t('aiTutor.name') }}
          </button>
        </div>
      }
    </ng-container>
  `,
})
export class AiTutorComponent {
  org = input.required<string>();
  courseId = input.required<string>();
  lessonId = input<string | null>(null);

  private api = inject(AiTutorService);
  private log = viewChild<ElementRef<HTMLElement>>('log');
  protected status = signal<AiStatus | null>(null);
  protected open = signal(false);
  protected busy = signal(false);
  protected turns = signal<Turn[]>([]);
  protected question = '';

  constructor() {
    effect(() => {
      const [org, course] = [this.org(), this.courseId()];
      if (!org || !course) return;
      this.turns.set([]);
      this.api.status(org, course).subscribe({ next: s => this.status.set(s), error: () => this.status.set(null) });
    });
  }

  private scrollDown(): void {
    setTimeout(() => { const el = this.log()?.nativeElement; if (el) el.scrollTop = el.scrollHeight; });
  }

  protected send(): void {
    const text = this.question.trim();
    if (text.length < 5 || this.busy()) return;
    this.question = '';
    this.turns.update(t => [...t, { role: 'me', text }]);
    this.scrollDown();
    this.busy.set(true);
    this.api.ask(this.org(), this.courseId(), text, this.lessonId()).subscribe({
      next: a => {
        this.busy.set(false);
        this.status.update(s => (s ? { ...s, remainingToday: a.remainingToday } : s));
        this.turns.update(t => [...t, { role: 'tutor', text: a.answer, answer: a, note: a.refused ? 'refused' : undefined }]);
        this.scrollDown();
      },
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        if (e.status === 403) {
          this.status.set(null); // switched off while the chat was open
          return;
        }
        this.turns.update(t => [...t, { role: 'tutor', text: '', note: e.status === 429 ? 'limit' : 'busy' }]);
        this.scrollDown();
        if (e.status === 429) this.status.update(s => (s ? { ...s, remainingToday: 0 } : s));
      },
    });
  }

  protected rate(turn: Turn, helpful: boolean): void {
    if (!turn.answer) return;
    this.api.rate(this.org(), this.courseId(), turn.answer.queryId, helpful).subscribe(() => {
      turn.rated = helpful;
      this.turns.update(t => [...t]);
    });
  }

  protected sourceNames(answer: AiAnswer): string {
    return answer.sources.map(s => s.lessonTitle).join('، ');
  }
}
