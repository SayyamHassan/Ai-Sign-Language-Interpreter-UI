import { Injectable } from '@angular/core';
import { Observable, BehaviorSubject, finalize } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

const API_URL = `${environment.apiUrl}/api/gestures`;

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface FrameLandmarks {
  landmarks: Landmark[];
}

export interface LandmarkSequencePayload {
  frames: FrameLandmarks[];
}

export interface GesturePredictionResponse {
  gesture: string;
  confidence: number;
}

@Injectable({
  providedIn: 'root'
})
export class GestureInterpreterService {

  isLoading$: Observable<boolean>;
  private isLoadingSubject: BehaviorSubject<boolean>;

  constructor(private http: HttpClient) {
    this.isLoadingSubject = new BehaviorSubject<boolean>(false);
    this.isLoading$ = this.isLoadingSubject.asObservable();
  }

  detectGesture(frames: FrameLandmarks[]): Observable<GesturePredictionResponse> {
    this.isLoadingSubject.next(true);

    const payload: LandmarkSequencePayload = {
      frames: frames
    };

    return this.http.post<GesturePredictionResponse>(
      `${API_URL}/detect-gesture`,
      payload
    ).pipe(
      finalize(() => this.isLoadingSubject.next(false))
    );
  }
}