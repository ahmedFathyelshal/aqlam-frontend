import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ApiEndpoints } from '../constants/api-endpoints';
import { ApiResponse } from '../models/api-response.model';

/** Browser push for the signed-in user: asks permission, subscribes this browser and tells the server. */
@Injectable({ providedIn: 'root' })
export class PushService {
  private http = inject(HttpClient);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** True when this browser can do push and the server has it set up. */
  readonly available = signal(false);
  readonly enabled = signal(false);
  readonly blocked = signal(false);
  readonly busy = signal(false);
  /** Every kind of notification and whether it is pushed to this person's browsers. */
  readonly types = signal<{ type: string; enabled: boolean }[]>([]);

  private key: string | null = null;

  async init(): Promise<void> {
    if (!this.browser || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    try {
      const res = await firstValueFrom(this.http.get<ApiResponse<{ publicKey: string | null }>>(ApiEndpoints.Me.PushKey));
      this.key = res.data.publicKey;
    } catch {
      return;
    }
    if (!this.key) return;
    this.available.set(true);
    this.blocked.set(Notification.permission === 'denied');
    const registration = await navigator.serviceWorker.getRegistration('/push-sw.js');
    this.enabled.set(!!(await registration?.pushManager.getSubscription()) && Notification.permission === 'granted');
    if (this.enabled()) await this.loadTypes();
  }

  private async loadTypes(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<ApiResponse<{ types: { type: string; enabled: boolean }[] }>>(ApiEndpoints.Me.PushPreferences));
      this.types.set(res.data.types);
    } catch {
      /* the switch still works; the list just stays hidden */
    }
  }

  /** Turns one kind of notification on or off for push (the bell still lists it either way). */
  async setType(type: string, enabled: boolean): Promise<void> {
    const previous = this.types();
    const next = previous.map(t => (t.type === type ? { ...t, enabled } : t));
    this.types.set(next);
    try {
      await firstValueFrom(this.http.put(ApiEndpoints.Me.PushPreferences, { muted: next.filter(t => !t.enabled).map(t => t.type) }));
    } catch {
      this.types.set(previous);
    }
  }

  async enable(): Promise<void> {
    if (!this.key || this.busy()) return;
    this.busy.set(true);
    try {
      const permission = await Notification.requestPermission();
      this.blocked.set(permission === 'denied');
      if (permission !== 'granted') return;

      const registration = await navigator.serviceWorker.register('/push-sw.js');
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(this.key) }));
      const json = subscription.toJSON();
      await firstValueFrom(
        this.http.post(ApiEndpoints.Me.PushSubscribe, { endpoint: json.endpoint, p256dh: json.keys?.['p256dh'], auth: json.keys?.['auth'] })
      );
      this.enabled.set(true);
      await this.loadTypes();
    } finally {
      this.busy.set(false);
    }
  }

  async disable(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration('/push-sw.js');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await firstValueFrom(this.http.post(ApiEndpoints.Me.PushUnsubscribe, { endpoint: subscription.endpoint }));
        await subscription.unsubscribe();
      }
      this.enabled.set(false);
    } finally {
      this.busy.set(false);
    }
  }
}

function toBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
