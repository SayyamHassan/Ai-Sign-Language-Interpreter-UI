import { Injectable } from '@angular/core';
import { Observable, BehaviorSubject, finalize } from 'rxjs';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

const API_URL = `${environment.apiUrl}/api/gestures`;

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

  // 🔹 Send hand landmarks array for gesture detection
detectGesture(landmarks: { x: number; y: number; z: number }[]): Observable<{ gesture: string }> {
  this.isLoadingSubject.next(true);

  return this.http.post<{ gesture: string }>(
    `${API_URL}/detect-gesture`,
    { landmarks } // send as JSON
  ).pipe(
    finalize(() => this.isLoadingSubject.next(false))
  );
}


}
