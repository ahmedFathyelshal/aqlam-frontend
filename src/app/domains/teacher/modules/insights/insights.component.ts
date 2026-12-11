import { Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { CourseInsightDetail, InsightsService, RevenueInsights, TeacherInsights } from '@/app/core/insights/insights.service';
import { formatPrice } from '@/app/core/marketplace/marketplace.service';
import { OrgContextService } from '@/app/core/organizations/org-context.service';
import { pluralKey } from '@/app/core/transloco/plural';

/**
 * Teacher insights: a morning read of who is learning, who needs a call, where lessons lose people and what was
 * earned. Revenue is only fetched for people who may see finance.
 */
@Component({
  selector: 'app-insights',
  imports: [MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <div class="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        <header class="page-header">
          <div>
            <h1 class="page-title">{{ t('insights.title') }}</h1>
            <p class="text-sm text-muted">{{ t('insights.lead') }}</p>
          </div>
        </header>

        @if (failed()) {
          <p class="alert alert-danger" role="alert">{{ t('insights.loadError') }}</p>
        } @else if (data(); as d) {
          <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div class="stat flex flex-col gap-1"><span class="stat-label">{{ t('insights.learners') }}</span><span class="stat-value tabular-nums">{{ d.totals.learners }}</span></div>
            <div class="stat flex flex-col gap-1"><span class="stat-label">{{ t('insights.active') }}</span><span class="stat-value tabular-nums">{{ d.totals.activeLast7Days }}</span></div>
            <div class="stat flex flex-col gap-1"><span class="stat-label">{{ t('insights.progress') }}</span><span class="stat-value tabular-nums">{{ d.totals.averageProgressPercent }}%</span></div>
            <div class="stat flex flex-col gap-1"><span class="stat-label">{{ t('insights.completed') }}</span><span class="stat-value tabular-nums">{{ d.totals.completed }}</span></div>
          </div>

          <div class="flex flex-col gap-6">
            <section class="card" aria-labelledby="risk-title">
              <div class="card-header flex flex-wrap items-center gap-3">
                <h2 id="risk-title" class="grow font-bold">{{ t('insights.riskTitle') }}</h2>
                <label class="flex items-center gap-2 text-sm">
                  <span class="text-muted">{{ t('insights.threshold') }}</span>
                  <select class="select w-24" [value]="threshold()" (change)="setThreshold($any($event.target).value)">
                    @for (n of thresholds; track n) { <option [value]="n" [selected]="n === threshold()">{{ n }}%</option> }
                  </select>
                </label>
              </div>
              <div class="card-body">
                <p class="mb-3 text-sm text-muted">{{ t('insights.riskHint') }}</p>
                @if (d.atRisk.length) {
                  <ul class="flex flex-col divide-y divide-line-soft">
                    @for (r of d.atRisk; track r.userId + r.courseId + r.reason) {
                      <li class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                        <mat-icon [svgIcon]="r.reason === 'LowQuiz' ? 'triangle-alert' : 'user-x'" class="icon-size-5 shrink-0" [class]="r.reason === 'LowQuiz' ? 'text-danger-700' : 'text-muted'" />
                        <div class="min-w-0 grow">
                          <p class="truncate font-semibold">{{ r.fullName }} <span class="font-normal text-muted">· {{ r.courseTitle }}</span></p>
                          <p class="text-sm text-muted">
                            @if (r.reason === 'LowQuiz') { {{ t('insights.lowQuiz', { percent: r.quizPercent, quiz: r.quizTitle }) }} }
                            @else { {{ t('insights.inactive') }} · {{ r.lastAccessedAtUtc ? t('insights.lastSeen', { date: day(r.lastAccessedAtUtc) }) : t('insights.never') }} }
                            · {{ t('insights.progressOf', { percent: r.progressPercent }) }}
                          </p>
                        </div>
                      </li>
                    }
                  </ul>
                  @if (d.atRiskTotal > d.atRisk.length) {
                    <p class="mt-2 text-sm text-muted">{{ t('insights.riskMore', { count: d.atRiskTotal - d.atRisk.length }) }}</p>
                  }
                } @else {
                  <p class="text-sm text-muted">{{ t('insights.riskNone') }}</p>
                }
              </div>
            </section>

            <section class="card" aria-labelledby="courses-title">
              <div class="card-header"><h2 id="courses-title" class="font-bold">{{ t('insights.coursesTitle') }}</h2></div>
              @if (d.courses.length) {
                <ul class="divide-y divide-line-soft">
                  @for (c of d.courses; track c.courseId) {
                    <li class="flex flex-col gap-2 px-4 py-3">
                      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span class="grow truncate font-semibold">{{ c.title }}</span>
                        <span class="text-sm text-muted tabular-nums">{{ t('insights.colLearners') }} {{ c.learners }} · {{ t('insights.colActive') }} {{ c.activeLast7Days }} · {{ t('insights.colDone') }} {{ c.completed }}@if (c.quizAveragePercent !== null) { · {{ t('insights.colQuiz') }} {{ c.quizAveragePercent }}% }</span>
                        <button type="button" class="btn btn-sm btn-ghost" (click)="open(c.courseId)" [attr.aria-expanded]="detail()?.courseId === c.courseId">{{ t('insights.details') }}</button>
                      </div>
                      <div class="flex items-center gap-2" role="img" [attr.aria-label]="t('insights.colProgress') + ' ' + c.averageProgressPercent + '%'">
                        <div class="h-2 grow overflow-hidden rounded-full bg-line-soft"><div class="h-full rounded-full bg-primary-600" [style.width.%]="c.averageProgressPercent"></div></div>
                        <span class="w-10 text-end text-sm tabular-nums">{{ c.averageProgressPercent }}%</span>
                      </div>

                      @if (detail(); as x) {
                        @if (x.courseId === c.courseId) {
                          <div class="mt-2 rounded-lg border border-line-soft p-3">
                            <h3 class="font-bold">{{ t('insights.funnelTitle') }}</h3>
                            <p class="mb-3 text-sm text-muted">{{ t('insights.funnelHint') }}</p>
                            <ol class="flex flex-col gap-2">
                              @for (l of x.lessons; track l.lessonId) {
                                <li class="flex flex-col gap-1">
                                  <div class="flex items-center gap-2 text-sm">
                                    <span class="grow truncate">{{ l.title }}</span>
                                    <span class="text-muted tabular-nums">{{ t('insights.lessonStarted', { count: l.started }) }}@if (l.type === 'Video') { · {{ t('insights.lessonWatched', { percent: l.averageWatchedPercent }) }} }</span>
                                    <span class="w-10 text-end font-semibold tabular-nums">{{ l.completionPercent }}%</span>
                                  </div>
                                  <div class="h-2 overflow-hidden rounded-full bg-line-soft"><div class="h-full rounded-full" [class]="barColor(l.completionPercent)" [style.width.%]="l.completionPercent"></div></div>
                                </li>
                              }
                            </ol>
                            @if (x.quizzes.length) {
                              <h3 class="mt-4 font-bold">{{ t('insights.quizzesTitle') }}</h3>
                              <ul class="mt-2 flex flex-col divide-y divide-line-soft text-sm">
                                @for (q of x.quizzes; track q.lessonId) {
                                  <li class="flex flex-wrap items-center gap-x-4 py-2"><span class="grow truncate font-semibold">{{ q.title }}</span>
                                    <span class="text-muted tabular-nums">{{ t('insights.quizAttempts') }} {{ q.attempts }} · {{ t('insights.quizAverage') }} {{ q.averageScorePercent }}% · {{ t('insights.quizPass') }} {{ q.passRatePercent }}%</span></li>
                                }
                              </ul>
                            }
                            <button type="button" class="btn btn-sm btn-ghost mt-3" (click)="detail.set(null)">{{ t('insights.close') }}</button>
                          </div>
                        }
                      }
                    </li>
                  }
                </ul>
              } @else {
                <div class="empty"><mat-icon svgIcon="chart-column" class="empty-icon" /><p>{{ t('insights.noCourses') }}</p></div>
              }
            </section>

            @if (canSeeRevenue()) {
              <section class="card" aria-labelledby="rev-title">
                <div class="card-header"><h2 id="rev-title" class="font-bold">{{ t('insights.revenueTitle') }}</h2></div>
                <div class="card-body">
                  <p class="mb-3 text-sm text-muted">{{ t('insights.revenueHint') }}</p>
                  @if (revenue(); as r) {
                    @if (r.months.length) {
                      <div class="overflow-x-auto">
                        <table class="table w-full text-sm">
                          <thead><tr><th class="text-start">{{ t('insights.colMonth') }}</th><th class="text-end">{{ t('insights.colSales') }}</th><th class="text-end">{{ t('insights.colRefunds') }}</th><th class="text-end">{{ t('insights.colGross') }}</th><th class="text-end">{{ t('insights.colNet') }}</th></tr></thead>
                          <tbody>
                            @for (m of r.months; track m.month + m.currency) {
                              <tr><td>{{ month(m.month) }}</td><td class="text-end tabular-nums">{{ m.sales }}</td><td class="text-end tabular-nums">{{ m.refunds }}</td><td class="text-end tabular-nums">{{ money(m.gross, m.currency) }}</td><td class="text-end font-bold tabular-nums">{{ money(m.net, m.currency) }}</td></tr>
                            }
                          </tbody>
                        </table>
                      </div>
                      @if (r.courses.length) {
                        <h3 class="mt-4 font-bold">{{ t('insights.topCourses') }}</h3>
                        <ul class="mt-2 flex flex-col divide-y divide-line-soft text-sm">
                          @for (c of r.courses; track c.courseId + c.currency) {
                            <li class="flex gap-3 py-2"><span class="grow truncate">{{ c.title }}</span><span class="text-muted tabular-nums">{{ c.sales }}</span><span class="font-bold tabular-nums">{{ money(c.net, c.currency) }}</span></li>
                          }
                        </ul>
                      }
                    } @else {
                      <p class="text-sm text-muted">{{ t('insights.noRevenue') }}</p>
                    }
                  }
                </div>
              </section>
            }
          </div>
        } @else {
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">@for (i of [1, 2, 3, 4]; track i) { <div class="skeleton h-24"></div> }</div>
        }
      </div>
    </ng-container>
  `,
})
export default class InsightsComponent {
  protected plural = (key: string, count: number) => pluralKey(key, count, this.transloco.getActiveLang());
  private api = inject(InsightsService);
  private transloco = inject(TranslocoService);
  private context = inject(OrgContextService);
  private org = this.context.activeOrg()?.slug ?? '';

  protected thresholds = [40, 50, 60, 70];
  protected data = signal<TeacherInsights | null>(null);
  protected detail = signal<CourseInsightDetail | null>(null);
  protected revenue = signal<RevenueInsights | null>(null);
  protected failed = signal(false);
  protected threshold = signal(50);
  protected canSeeRevenue = computed(() => this.context.can('finance.view') && this.context.activeOrg()?.type !== 'School');

  constructor() {
    this.load();
    if (this.canSeeRevenue()) this.api.revenue(this.org).subscribe({ next: r => this.revenue.set(r), error: () => this.revenue.set({ months: [], courses: [] }) });
  }

  protected setThreshold(value: string): void {
    this.threshold.set(Number(value));
    this.load();
  }

  protected open(courseId: string): void {
    if (this.detail()?.courseId === courseId) {
      this.detail.set(null);
      return;
    }
    this.api.course(this.org, courseId).subscribe(d => this.detail.set(d));
  }

  /** A lesson most students finish is green; one that loses many is flagged. */
  protected barColor(percent: number): string {
    return percent >= 70 ? 'bg-primary-600' : percent >= 40 ? 'bg-warning-500' : 'bg-danger-700';
  }

  protected money(amount: number, currency: string): string {
    return formatPrice(amount, currency, this.transloco.getActiveLang());
  }

  protected day(iso: string): string {
    return new Intl.DateTimeFormat(this.locale(), { day: 'numeric', month: 'short' }).format(new Date(iso));
  }

  protected month(yyyyMm: string): string {
    const [y, m] = yyyyMm.split('-').map(Number);
    return new Intl.DateTimeFormat(this.locale(), { month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, 1)));
  }

  private load(): void {
    this.api.overview(this.org, this.threshold()).subscribe({ next: d => this.data.set(d), error: () => this.failed.set(true) });
  }

  private locale(): string {
    return this.transloco.getActiveLang() === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB';
  }
}
