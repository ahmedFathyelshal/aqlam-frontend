import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';

import { environment } from '@/environments/environment';
import { ApiResponse } from '../models/api-response.model';

const url = (path: string) => `${environment.apiUrl}/chat${path}`;

export type ChatConversation = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  otherUserId: string;
  otherName: string;
  otherRole: string;
  lastMessagePreview: string | null;
  lastMessageAtUtc: string | null;
  lastMessageMine: boolean;
  unreadCount: number;
  /** False when the school switched chat off: the history stays readable but nothing can be sent. */
  chatOpen: boolean;
};
export type ChatMessage = { id: string; senderUserId: string; mine: boolean; body: string | null; isHidden: boolean; createdAtUtc: string };
export type ChatThread = { conversation: ChatConversation; messages: ChatMessage[] };
export type ChatSuggestion = { status: 'Ready' | 'NoQuestion' | 'NoCourses' | 'NotCovered'; text: string | null; sources: string[]; provider: string };
export type ChatContact = { userId: string; name: string; role: string };
export type ChatOrganization = { id: string; name: string; slug: string };

/** One-to-one chat between staff, students and the parents of a school's students. */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private http = inject(HttpClient);

  /** Unread messages across all conversations, for the header badge. */
  readonly unread = signal(0);

  inbox(): Observable<ChatConversation[]> {
    return this.http.get<ApiResponse<{ unreadTotal: number; items: ChatConversation[] }>>(url('/conversations')).pipe(
      map(r => r.data),
      tap(page => this.unread.set(page.unreadTotal)),
      map(page => page.items)
    );
  }

  refreshUnread(): Observable<number> {
    return this.http.get<ApiResponse<number>>(url('/unread-count')).pipe(
      map(r => r.data),
      tap(count => this.unread.set(count))
    );
  }

  organizations(): Observable<ChatOrganization[]> {
    return this.http.get<ApiResponse<ChatOrganization[]>>(url('/organizations')).pipe(map(r => r.data));
  }

  contacts(organizationId: string, search: string): Observable<ChatContact[]> {
    const q = search.trim() ? `&q=${encodeURIComponent(search.trim())}` : '';
    return this.http.get<ApiResponse<ChatContact[]>>(url(`/contacts?organizationId=${organizationId}${q}`)).pipe(map(r => r.data));
  }

  start(organizationId: string, userId: string): Observable<ChatConversation> {
    return this.http.post<ApiResponse<ChatConversation>>(url('/conversations'), { organizationId, userId }).pipe(map(r => r.data));
  }

  /** Opening a thread marks it read; `after` (a message time) fetches only newer messages. */
  open(id: string, after?: string): Observable<ChatThread> {
    const q = after ? `?after=${encodeURIComponent(after)}` : '';
    return this.http.get<ApiResponse<ChatThread>>(url(`/conversations/${id}${q}`)).pipe(map(r => r.data));
  }

  send(id: string, body: string): Observable<ChatMessage> {
    return this.http.post<ApiResponse<ChatMessage>>(url(`/conversations/${id}/messages`), { body }).pipe(map(r => r.data));
  }

  /** A draft reply from the teacher's own lessons; never sent by itself. */
  suggestReply(orgSlug: string, id: string): Observable<ChatSuggestion> {
    return this.http.post<ApiResponse<ChatSuggestion>>(`${environment.apiUrl}/orgs/${encodeURIComponent(orgSlug)}/chat/conversations/${id}/suggest-reply`, null).pipe(map(r => r.data));
  }

  report(messageId: string, reason: string): Observable<unknown> {
    return this.http.post(url(`/messages/${messageId}/report`), { reason });
  }
}
