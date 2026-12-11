import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '@/environments/environment';
import { ApiResponse } from '../models/api-response.model';

const url = (org: string, path: string) => `${environment.apiUrl}/orgs/${encodeURIComponent(org)}${path}`;

export type AiSettings = { isEnabled: boolean; dailyQueryLimit: number; customPrompt: string | null; welcomeMessage: string | null; ready: boolean; materialLessons: number; provider: string };
export type AiStatus = { available: boolean; welcomeMessage: string | null; dailyLimit: number; remainingToday: number };
export type AiSource = { lessonId: string; lessonTitle: string; excerpt: string };
export type AiAnswer = { queryId: string; answer: string; refused: boolean; sources: AiSource[]; remainingToday: number };

@Injectable({ providedIn: 'root' })
export class AiTutorService {
  private http = inject(HttpClient);

  settings(org: string, courseId: string): Observable<AiSettings> {
    return this.http.get<ApiResponse<AiSettings>>(url(org, `/courses/${courseId}/ai-settings`)).pipe(map(r => r.data));
  }

  saveSettings(org: string, courseId: string, body: Pick<AiSettings, 'isEnabled' | 'dailyQueryLimit' | 'customPrompt' | 'welcomeMessage'>): Observable<AiSettings> {
    return this.http.put<ApiResponse<AiSettings>>(url(org, `/courses/${courseId}/ai-settings`), body).pipe(map(r => r.data));
  }

  status(org: string, courseId: string): Observable<AiStatus> {
    return this.http.get<ApiResponse<AiStatus>>(url(org, `/learn/courses/${courseId}/ai`)).pipe(map(r => r.data));
  }

  ask(org: string, courseId: string, question: string, lessonId: string | null): Observable<AiAnswer> {
    return this.http.post<ApiResponse<AiAnswer>>(url(org, `/learn/courses/${courseId}/ai/ask`), { question, lessonId }).pipe(map(r => r.data));
  }

  rate(org: string, courseId: string, queryId: string, helpful: boolean): Observable<unknown> {
    return this.http.post(url(org, `/learn/courses/${courseId}/ai/${queryId}/rating`), { helpful });
  }
}
