import { Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { AiSettings, AiTutorService } from '@/app/core/learning/ai-tutor.service';

/** The course's AI helper switches: on/off, how many questions a student may ask per day, tone, greeting. */
@Component({
  selector: 'app-ai-settings',
  imports: [FormsModule, MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (settings(); as s) {
        <details class="card mb-4">
          <summary class="card-header flex cursor-pointer items-center gap-2">
            <mat-icon svgIcon="sparkles" class="icon-size-5 text-primary-600" />
            <span class="grow font-bold">{{ t('aiSettings.title') }}</span>
            <span class="badge" [class]="s.isEnabled ? 'badge-success' : 'badge-neutral'">{{ s.isEnabled ? t('aiSettings.on') : t('aiSettings.off') }}</span>
          </summary>
          <div class="card-body flex flex-col gap-3">
            <p class="text-sm text-muted">{{ t('aiSettings.lead') }}</p>
            <label class="flex items-center gap-2 font-semibold"><input type="checkbox" [(ngModel)]="form.isEnabled" name="enabled" />{{ t('aiSettings.enable') }}</label>
            @if (form.isEnabled && !s.ready) { <p class="alert alert-warning" role="alert">{{ t('aiSettings.noMaterials') }}</p> }
            @if (s.ready) { <p class="text-sm text-muted">{{ t('aiSettings.ready', { count: s.materialLessons }) }}</p> }
            <label class="field"><span class="field-label">{{ t('aiSettings.limit') }}</span>
              <input class="input w-28" type="number" min="0" max="500" [(ngModel)]="form.dailyQueryLimit" name="limit" />
              <span class="field-hint">{{ t('aiSettings.limitHint') }}</span></label>
            <label class="field"><span class="field-label">{{ t('aiSettings.welcome') }}</span>
              <input class="input" maxlength="250" [(ngModel)]="welcome" name="welcome" /></label>
            <label class="field"><span class="field-label">{{ t('aiSettings.prompt') }}</span>
              <textarea class="input" rows="3" maxlength="1000" [(ngModel)]="prompt" name="prompt"></textarea>
              <span class="field-hint">{{ t('aiSettings.promptHint') }}</span></label>
            <button type="button" class="btn btn-secondary self-start" [disabled]="saving()" (click)="save()">{{ t('aiSettings.save') }}</button>
          </div>
        </details>
      }
    </ng-container>
  `,
})
export class AiSettingsComponent {
  org = input.required<string>();
  courseId = input.required<string>();

  private api = inject(AiTutorService);
  private snackBar = inject(MatSnackBar);
  private transloco = inject(TranslocoService);
  protected settings = signal<AiSettings | null>(null);
  protected saving = signal(false);
  protected form = { isEnabled: false, dailyQueryLimit: 20 };
  protected welcome = '';
  protected prompt = '';

  constructor() {
    effect(() => {
      const id = this.courseId();
      if (id) this.api.settings(this.org(), id).subscribe(s => this.apply(s));
    });
  }

  private apply(s: AiSettings): void {
    this.settings.set(s);
    this.form = { isEnabled: s.isEnabled, dailyQueryLimit: s.dailyQueryLimit };
    this.welcome = s.welcomeMessage ?? '';
    this.prompt = s.customPrompt ?? '';
  }

  protected save(): void {
    this.saving.set(true);
    this.api.saveSettings(this.org(), this.courseId(), { ...this.form, welcomeMessage: this.welcome.trim() || null, customPrompt: this.prompt.trim() || null }).subscribe({
      next: s => {
        this.saving.set(false);
        this.apply(s);
        this.snackBar.open(this.transloco.translate('aiSettings.saved'), undefined, { duration: 3000 });
      },
      error: () => {
        this.saving.set(false);
        this.snackBar.open(this.transloco.translate('aiSettings.failed'), undefined, { duration: 5000 });
      },
    });
  }
}
