import { Component, ElementRef, ViewChild, OnDestroy, AfterViewInit } from '@angular/core';
import { GestureInterpreterService, FrameLandmarks } from '../../service/gesture-interpreter.service';
import { Hands, Results, HAND_CONNECTIONS } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';

declare const window: any;

@Component({
  selector: 'app-gesture-interpreter',
  templateUrl: './gesture-interpreter.component.html',
  styleUrls: ['./gesture-interpreter.component.css']
})
export class GestureInterpreterComponent implements AfterViewInit, OnDestroy {

  detectedText: string = '';
  confidence: number = 0;

  sentenceWords: string[] = [];
  finalSentence: string = '';

  isCameraRunning: boolean = false;
  isPredicting: boolean = false;

  sequenceBuffer: FrameLandmarks[] = [];
  readonly SEQUENCE_LENGTH = 30;

  lastPrediction: string = '';
  lastPredictionTime: number = 0;
  readonly predictionCooldown = 1500;

  @ViewChild('video', { static: false }) videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas', { static: false }) canvasRef!: ElementRef<HTMLCanvasElement>;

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

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js';
    script.onload = () => this.initMediaPipeHands();
    document.body.appendChild(script);
  }

  ngOnDestroy() {
    if (this.camera) {
      this.camera.stop();
    }
  }

  startCamera() {
    if (this.camera) {
      this.camera.start();
      this.isCameraRunning = true;
    }
  }

  stopCamera() {
    if (this.camera) {
      this.camera.stop();
      this.isCameraRunning = false;
    }
  }

  initMediaPipeHands() {
    this.hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    this.hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6
    });

    this.hands.onResults((results: Results) => this.onResults(results));

    this.camera = new Camera(this.video, {
      onFrame: async () => {
        await this.hands.send({ image: this.video });
      },
      width: 640,
      height: 480
    });

    this.camera.start();
    this.isCameraRunning = true;
  }

  onResults(results: Results) {
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {

  for (const landmarks of results.multiHandLandmarks) {
    // @ts-ignore
    window.drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: 'lime', lineWidth: 2 });
    // @ts-ignore
    window.drawLandmarks(ctx, landmarks, { color: 'lime', lineWidth: 2 });
  }

  this.addFrameToSequence(results.multiHandLandmarks);
}

    ctx.restore();
  }

addFrameToSequence(multiHandLandmarks: { x: number; y: number; z: number }[][]) {
  let combinedLandmarks: { x: number; y: number; z: number }[] = [];

  if (multiHandLandmarks.length > 0) {
    combinedLandmarks = combinedLandmarks.concat(
      multiHandLandmarks[0].map(point => ({
        x: point.x,
        y: point.y,
        z: point.z
      }))
    );
  }

  if (multiHandLandmarks.length > 1) {
    combinedLandmarks = combinedLandmarks.concat(
      multiHandLandmarks[1].map(point => ({
        x: point.x,
        y: point.y,
        z: point.z
      }))
    );
  }

  const frame: FrameLandmarks = {
    landmarks: combinedLandmarks
  };

  this.sequenceBuffer.push(frame);

  if (this.sequenceBuffer.length >= this.SEQUENCE_LENGTH && !this.isPredicting) {
    const framesToSend = [...this.sequenceBuffer];
    this.sequenceBuffer = [];
    this.sendSequenceToBackend(framesToSend);
  }
}

  sendSequenceToBackend(frames: FrameLandmarks[]) {
    this.isPredicting = true;

    this.gestureService.detectGesture(frames).subscribe({
      next: (res) => {
        this.detectedText = res.gesture;
        this.confidence = res.confidence;

        this.addWordToSentence(res.gesture);

        this.isPredicting = false;
      },
      error: (err) => {
        console.error('Detection error:', err);
        this.isPredicting = false;
      }
    });
  }

  addWordToSentence(word: string) {
    const currentTime = Date.now();

    if (
      word !== this.lastPrediction ||
      currentTime - this.lastPredictionTime > this.predictionCooldown
    ) {
      this.sentenceWords.push(word);
      this.finalSentence = this.sentenceWords.join(' ');

      this.lastPrediction = word;
      this.lastPredictionTime = currentTime;
    }
  }

  clearSentence() {
    this.sentenceWords = [];
    this.finalSentence = '';
    this.detectedText = '';
    this.confidence = 0;
    this.lastPrediction = '';
  }

  speakText() {
    if (!this.finalSentence) return;

    const speech = new SpeechSynthesisUtterance(this.finalSentence);
    speech.lang = 'en-US';
    window.speechSynthesis.speak(speech);
  }
}