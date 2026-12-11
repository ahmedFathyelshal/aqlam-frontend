import { Component } from '@angular/core';
import { AqPortalShell, PortalNavItem } from '@/app/shared/layout/portal-shell';

/** Shell for the messages page; a single destination, so the shell shows no navigation and the logo leads home. */
@Component({
  selector: 'chat-layout',
  imports: [AqPortalShell],
  template: `<aq-portal-shell [items]="items" />`,
})
export class ChatLayout {
  protected items: PortalNavItem[] = [{ key: 'chat.title', icon: 'message-circle', link: '/' }];
}
