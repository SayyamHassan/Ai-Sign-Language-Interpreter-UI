import { Component, ElementRef, ViewChild, OnDestroy, AfterViewInit } from '@angular/core';
import { GestureInterpreterService } from '../../service/gesture-interpreter.service';
import { Hands, Results, HAND_CONNECTIONS } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';
declare const window: any;

@Component({
  selector: 'app-gesture-interpreter',
  templateUrl: './gesture-interpreter.component.html',
  styleUrls: ['./gesture-interpreter.component.css']
})
export class GestureInterpreterComponent implements AfterViewInit, OnDestroy {

  detectedText: string = "";

  @ViewChild('video', { static: false }) videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas', { static: false }) canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('cameraWrapper', { static: false }) cameraWrapperRef!: ElementRef<HTMLDivElement>;

  video!: HTMLVideoElement;
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;

  camera!: Camera;
  hands!: Hands;

  constructor(private gestureService: GestureInterpreterService) {}
 ngAfterViewInit() {
  this.video = this.videoRef.nativeElement;
  this.canvas = this.canvasRef.nativeElement;
  this.ctx = this.canvas.getContext('2d')!;

  ngAfterViewInit() {
    this.video = this.videoRef.nativeElement;
    this.canvas = this.canvasRef.nativeElement;
    this.ctx = this.canvas.getContext('2d')!;
    
    // Load MediaPipe drawing utils dynamically
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js';
    script.onload = () => this.initMediaPipeHands();
    document.body.appendChild(script);
  }

  ngOnDestroy() {
    if (this.camera) this.camera.stop();
  }

  startCamera() {
    if (!this.camera) {
      this.initMediaPipeHands(); // start camera if not started yet
    } else {
      this.camera.start();
    }
  }

  stopCamera() {
    if (this.camera) {
      this.camera.stop();
    }
  }

  initMediaPipeHands() {
    this.hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    this.hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7
    });

    this.hands.onResults((results: Results) => this.onResults(results));

    this.camera = new Camera(this.video, {
      onFrame: async () => await this.hands.send({ image: this.video }),
      width: 640,
      height: 480
    });
    this.camera.start();
  }

  onResults(results: Results) {
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (results.multiHandLandmarks) {
      for (const landmarks of results.multiHandLandmarks) {
        // Draw hand landmarks using MediaPipe drawing utils
        // @ts-ignore
        window.drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: 'lime', lineWidth: 2 });
        // @ts-ignore
        window.drawLandmarks(ctx, landmarks, { color: 'lime', lineWidth: 2 });

        // Send landmarks to backend
        this.sendLandmarksToBackend(landmarks);
      }
    }

    ctx.restore();
  }

  sendLandmarksToBackend(landmarks: { x: number; y: number; z: number }[]) {
    this.gestureService.detectGesture(landmarks).subscribe({
      next: res => this.detectedText = res.gesture,
      error: err => console.error('Detection error', err)
    });
  }

  speakText() {
    const speech = new SpeechSynthesisUtterance(this.detectedText);
    speech.lang = 'en-US';
    window.speechSynthesis.speak(speech);
  }

}
