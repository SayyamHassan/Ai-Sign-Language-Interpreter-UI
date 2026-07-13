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
  left_hand: Landmark[];
  right_hand: Landmark[];
}

export interface LandmarkSequencePayload {
  frames: FrameLandmarks[];
}

export interface TopPrediction {
  index?: number;
  class_index?: number;
  label: string;
  confidence: number;
}

export interface GesturePredictionResponse {
  gesture: string;
  confidence: number;

  top1?: {
    index: number;
    label: string;
    confidence: number;
  };

  top5?: TopPrediction[];

  top_predictions?: TopPrediction[];

  received_frames?: number;
  model_input_shape?: number[];
  input_shape?: number[];
  inference_time_ms?: number;
  input_variant?: string;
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
  generateSentence(words: string[]) {

  return this.http.post<any>(
    `${environment.apiUrl}/api/grammar/complete-sentence`,
    {
      glosses: words
    }
  );

}
}