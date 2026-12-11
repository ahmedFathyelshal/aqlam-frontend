import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '@/environments/environment';
import { ApiResponse } from '../models/api-response.model';

const orgApi = (org: string, path: string) => `${environment.apiUrl}/orgs/${encodeURIComponent(org)}${path}`;

export type InsightTotals = { learners: number; activeLast7Days: number; averageProgressPercent: number; completed: number };
export type CourseInsight = { courseId: string; title: string; learners: number; activeLast7Days: number; averageProgressPercent: number; completed: number; quizAveragePercent: number | null };
export type AtRiskStudent = {
  userId: string;
  fullName: string;
  courseId: string;
  courseTitle: string;
  reason: 'LowQuiz' | 'Inactive';
  quizPercent: number | null;
  quizTitle: string | null;
  lastAccessedAtUtc: string | null;
  progressPercent: number;
};
export type TeacherInsights = { totals: InsightTotals; courses: CourseInsight[]; atRiskThresholdPercent: number; atRiskTotal: number; atRisk: AtRiskStudent[] };

export type LessonInsight = { lessonId: string; title: string; type: string; started: number; completed: number; completionPercent: number; averageWatchedPercent: number };
export type QuizInsight = { lessonId: string; title: string; attempts: number; students: number; averageScorePercent: number; passRatePercent: number; passPercent: number };
export type CourseInsightDetail = { courseId: string; title: string; learners: number; lessons: LessonInsight[]; quizzes: QuizInsight[] };

export type RevenueMonth = { month: string; currency: string; sales: number; refunds: number; gross: number; net: number };
export type RevenueCourse = { courseId: string; title: string; currency: string; sales: number; net: number };
export type RevenueInsights = { months: RevenueMonth[]; courses: RevenueCourse[] };

@Injectable({ providedIn: 'root' })
export class InsightsService {
  private http = inject(HttpClient);

  overview(org: string, threshold?: number): Observable<TeacherInsights> {
    const query = threshold ? `?threshold=${threshold}` : '';
    return this.http.get<ApiResponse<TeacherInsights>>(orgApi(org, `/insights${query}`)).pipe(map(r => r.data));
  }

  course(org: string, courseId: string): Observable<CourseInsightDetail> {
    return this.http.get<ApiResponse<CourseInsightDetail>>(orgApi(org, `/insights/courses/${courseId}`)).pipe(map(r => r.data));
  }

  revenue(org: string): Observable<RevenueInsights> {
    return this.http.get<ApiResponse<RevenueInsights>>(orgApi(org, '/insights/revenue')).pipe(map(r => r.data));
  }
}
