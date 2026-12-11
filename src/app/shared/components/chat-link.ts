import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { catchError, EMPTY, interval, startWith, switchMap } from 'rxjs';

import { ChatService } from '@/app/core/chat/chat.service';

/** Header button to the messages page with the unread count. Polls once a minute (the page itself polls faster). */
@Component({
  selector: 'chat-link',
  imports: [MatIconModule, RouterLink, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      <a routerLink="/chat" class="btn-icon relative" [attr.aria-label]="t('chat.title')">
        <mat-icon svgIcon="message-circle" class="icon-size-5" />
        @if (chat.unread()) {
          <span class="absolute -top-1 -end-1 min-w-5 rounded-full bg-danger-700 px-1 text-center text-xs leading-5 font-extrabold text-white">{{ chat.unread() > 9 ? '9+' : chat.unread() }}</span>
        }
      </a>
    </ng-container>
  `,
})
export class ChatLink implements OnInit {
  protected chat = inject(ChatService);
  private destroyRef = inject(DestroyRef);
  private platformId = inject(PLATFORM_ID);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    interval(60_000)
      .pipe(startWith(0), switchMap(() => this.chat.refreshUnread().pipe(catchError(() => EMPTY))), takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }
}
