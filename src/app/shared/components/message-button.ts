import { Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

import { OrgContextService } from '@/app/core/organizations/org-context.service';

/**
 * Opens the messages page on a conversation with one person (starting it if it does not exist yet).
 * The API still decides who may write to whom; if it refuses, the messages page says so.
 */
@Component({
  selector: 'aq-message-button',
  imports: [MatIconModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (open()) {
        <a routerLink="/chat" class="btn btn-ghost btn-sm" [queryParams]="{ school: school(), user: user() }">
          <mat-icon svgIcon="message-circle" class="icon-size-4" />{{ t(teacher() ? 'chat.messageTeacher' : 'chat.message') }}
        </a>
      }
    </ng-container>
  `,
})
export class MessageButton {
  /** The school's slug. */
  readonly school = input.required<string>();
  /** The person to write to. */
  readonly user = input.required<string>();
  /** Words the button as "Message the teacher". */
  readonly teacher = input(false);

  private readonly orgs = inject(OrgContextService);
  /** Hidden when the school has switched messaging off. */
  protected readonly open = computed(() => this.orgs.memberships().find(m => m.slug === this.school())?.chatEnabled !== false);
}
