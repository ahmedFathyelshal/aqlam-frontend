import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ApiResponse } from '@/app/core/models/api-response.model';
import { OrgContextService } from '@/app/core/organizations/org-context.service';
import { environment } from '@/environments/environment';

export type UploadedVideo = { id: string; fileName: string; sizeBytes: number };
export type VideoStatus = { id: string; fileName: string; sizeBytes: number; status: string; streamStatus: 'None' | 'Processing' | 'Ready' | 'Failed' };
type UploadTicket = { videoId: string; method: string; url: string; headers: Record<string, string>; maxBytes: number };

/** Video types the server accepts (browsers play these without conversion). */
export const VIDEO_TYPES = ['video/mp4', 'video/webm'];

/** Attachment types the server accepts (documents and images; no web pages or archives). */
export const FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'text/plain',
];

/**
 * Uploads a lesson video: asks the API for an upload address, sends the file straight to the storage (not through the
 * API), then confirms. The file is sent with XMLHttpRequest, without cookies, because the bucket is on another origin
 * and gives progress for large files.
 */
@Injectable({ providedIn: 'root' })
export class VideoUploadService {
  private http = inject(HttpClient);
  private org = inject(OrgContextService);

  /** A lesson video. */
  upload(file: File, onProgress: (percent: number) => void): Promise<UploadedVideo> {
    return this.run(file, '', onProgress);
  }

  /** A lesson attachment (PDF, Office document, image), kept by the platform and shown only to enrolled students. */
  uploadFile(file: File, onProgress: (percent: number) => void): Promise<UploadedVideo> {
    return this.run(file, '/files', onProgress);
  }

  /** The stored file's name and whether its encrypted stream is ready (None, Processing, Ready or Failed). */
  async status(id: string): Promise<VideoStatus> {
    const base = `${environment.apiUrl}/orgs/${this.org.requireActiveSlug()}/videos`;
    return (await firstValueFrom(this.http.get<ApiResponse<VideoStatus>>(`${base}/${id}`))).data;
  }

  /** Starts (or restarts, after a failure) preparing the encrypted stream. */
  async prepareStream(id: string): Promise<VideoStatus> {
    const base = `${environment.apiUrl}/orgs/${this.org.requireActiveSlug()}/videos`;
    return (await firstValueFrom(this.http.post<ApiResponse<VideoStatus>>(`${base}/${id}/stream`, {}))).data;
  }

  private async run(file: File, suffix: string, onProgress: (percent: number) => void): Promise<UploadedVideo> {
    const base = `${environment.apiUrl}/orgs/${this.org.requireActiveSlug()}/videos`;
    const ticket = (await firstValueFrom(this.http.post<ApiResponse<UploadTicket>>(base + suffix, {
      fileName: file.name, contentType: file.type, sizeBytes: file.size,
    }))).data;

    await this.send(file, ticket, onProgress);
    const done = (await firstValueFrom(this.http.post<ApiResponse<{ id: string; fileName: string; sizeBytes: number }>>(`${base}/${ticket.videoId}/complete`, {}))).data;
    return { id: done.id, fileName: done.fileName, sizeBytes: done.sizeBytes };
  }

  private send(file: File, ticket: UploadTicket, onProgress: (percent: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(ticket.method, ticket.url);
      xhr.withCredentials = false;
      for (const [name, value] of Object.entries(ticket.headers)) xhr.setRequestHeader(name, value);
      xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`upload-${xhr.status}`)));
      xhr.onerror = () => reject(new Error('upload-network'));
      xhr.onabort = () => reject(new Error('upload-aborted'));
      xhr.send(file);
    });
  }
}
