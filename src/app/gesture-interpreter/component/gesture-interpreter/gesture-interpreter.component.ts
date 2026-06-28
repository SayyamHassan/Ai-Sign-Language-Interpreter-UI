import { Component, ElementRef, ViewChild, OnDestroy, AfterViewInit } from '@angular/core';
import { GestureInterpreterService, FrameLandmarks } from '../../service/gesture-interpreter.service';
import {
  Holistic,
  Results,
  HAND_CONNECTIONS
} from '@mediapipe/holistic';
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

  topPredictions: any[] = [];

  sentenceWords: string[] = [];
  finalSentence: string = '';

  isCameraRunning: boolean = false;
  isPredicting: boolean = false;

  sequenceBuffer: FrameLandmarks[] = [];
  readonly SEQUENCE_LENGTH = 30;

  /*
    Stabilizer settings:
    - Confidence must be at least 30% for sentence output
    - Same prediction must appear twice before adding to sentence
    - Backend is called after a small interval to avoid too many requests
  */
  readonly MIN_ACCEPT_CONFIDENCE = 0.30;
  readonly REQUIRED_STABLE_COUNT = 2;
  readonly PREDICTION_INTERVAL_MS = 700;

  lastApiCallTime: number = 0;

  stableCandidate: string = '';
  stableCandidateCount: number = 0;

  lastPrediction: string = '';
  lastPredictionTime: number = 0;
  readonly predictionCooldown = 4000;

  @ViewChild('video', { static: false }) videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas', { static: false }) canvasRef!: ElementRef<HTMLCanvasElement>;

  video!: HTMLVideoElement;
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;

  camera!: Camera;
  holistic!: Holistic;

  constructor(private gestureService: GestureInterpreterService) {}

  ngAfterViewInit() {
    this.video = this.videoRef.nativeElement;
    this.canvas = this.canvasRef.nativeElement;
    this.ctx = this.canvas.getContext('2d')!;

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js';
    script.onload = () => this.initMediaPipeHolistic();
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

    this.sequenceBuffer = [];
    this.detectedText = '';
    this.confidence = 0;
    this.topPredictions = [];
    this.resetStablePrediction();
  }

  initMediaPipeHolistic() {
    this.holistic = new Holistic({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
    });

    this.holistic.setOptions({
      modelComplexity: 1,
      smoothLandmarks: true,
      enableSegmentation: false,
      smoothSegmentation: false,
      refineFaceLandmarks: false,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6
    });

    this.holistic.onResults((results: Results) => this.onResults(results));

    this.camera = new Camera(this.video, {
      onFrame: async () => {
        await this.holistic.send({ image: this.video });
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

    if (this.video.videoWidth && this.video.videoHeight) {
      canvas.width = this.video.videoWidth;
      canvas.height = this.video.videoHeight;
    }

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    /*
      Final model uses only hand landmarks.
      So we draw and send only left hand + right hand.
      No pose, no face, no shoulders.
    */

    if (results.leftHandLandmarks) {
      // @ts-ignore
      window.drawConnectors(ctx, results.leftHandLandmarks, HAND_CONNECTIONS, {
        color: 'lime',
        lineWidth: 2
      });

      // @ts-ignore
      window.drawLandmarks(ctx, results.leftHandLandmarks, {
        color: 'lime',
        lineWidth: 2
      });
    }

    if (results.rightHandLandmarks) {
      // @ts-ignore
      window.drawConnectors(ctx, results.rightHandLandmarks, HAND_CONNECTIONS, {
        color: 'yellow',
        lineWidth: 2
      });

      // @ts-ignore
      window.drawLandmarks(ctx, results.rightHandLandmarks, {
        color: 'yellow',
        lineWidth: 2
      });
    }

    this.addFrameToSequence(results);

    ctx.restore();
  }

  hasVisibleHand(results: Results): boolean {
    const hasLeftHand =
      !!results.leftHandLandmarks && results.leftHandLandmarks.length > 0;

    const hasRightHand =
      !!results.rightHandLandmarks && results.rightHandLandmarks.length > 0;

    return hasLeftHand || hasRightHand;
  }

  addFrameToSequence(results: Results) {
    if (!this.hasVisibleHand(results)) {
      this.detectedText = 'Show your hand...';
      this.confidence = 0;
      this.sequenceBuffer = [];
      this.resetStablePrediction();
      return;
    }

    const frame: FrameLandmarks = {
      left_hand: this.convertHandLandmarks(results.leftHandLandmarks),
      right_hand: this.convertHandLandmarks(results.rightHandLandmarks)
    };

    this.sequenceBuffer.push(frame);

    if (this.sequenceBuffer.length > this.SEQUENCE_LENGTH) {
      this.sequenceBuffer.shift();
    }

    const currentTime = Date.now();

    const canPredict =
      this.sequenceBuffer.length === this.SEQUENCE_LENGTH &&
      !this.isPredicting &&
      currentTime - this.lastApiCallTime >= this.PREDICTION_INTERVAL_MS;

    if (canPredict) {
      const framesToSend = [...this.sequenceBuffer];
      this.lastApiCallTime = currentTime;
      this.sendSequenceToBackend(framesToSend);
    }
  }

  convertHandLandmarks(landmarks: any[] | undefined): { x: number; y: number; z: number }[] {
    const handPoints: { x: number; y: number; z: number }[] = [];

    if (landmarks && landmarks.length > 0) {
      for (let i = 0; i < 21; i++) {
        const point = landmarks[i];

        if (point) {
          handPoints.push({
            x: point.x ?? 0,
            y: point.y ?? 0,
            z: point.z ?? 0
          });
        } else {
          handPoints.push({ x: 0, y: 0, z: 0 });
        }
      }
    } else {
      for (let i = 0; i < 21; i++) {
        handPoints.push({ x: 0, y: 0, z: 0 });
      }
    }

    return handPoints;
  }

  sendSequenceToBackend(frames: FrameLandmarks[]) {
    this.isPredicting = true;

    this.gestureService.detectGesture(frames).subscribe({
      next: (res) => {
        const predictedGesture = res.gesture || '';
        const confidenceValue = res.confidence || 0;

        this.confidence = confidenceValue;
        this.topPredictions = res.top5 || res.top_predictions || [];

        if (!predictedGesture) {
          this.detectedText = 'Detecting...';
          this.resetStablePrediction();
          this.isPredicting = false;
          return;
        }

        this.detectedText = predictedGesture;

        if (confidenceValue < this.MIN_ACCEPT_CONFIDENCE) {
          this.resetStablePrediction();
          this.isPredicting = false;
          return;
        }

        this.handleStablePrediction(predictedGesture);

        this.isPredicting = false;
      },
      error: (err) => {
        console.error('Detection error:', err);
        this.detectedText = 'Backend error';
        this.isPredicting = false;
      }
    });
  }

  resetStablePrediction() {
    this.stableCandidate = '';
    this.stableCandidateCount = 0;
  }

  handleStablePrediction(word: string) {
    if (word === this.stableCandidate) {
      this.stableCandidateCount++;
    } else {
      this.stableCandidate = word;
      this.stableCandidateCount = 1;
    }

    if (this.stableCandidateCount >= this.REQUIRED_STABLE_COUNT) {
      this.addWordToSentence(word);
      this.resetStablePrediction();
    }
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
    this.topPredictions = [];
    this.lastPrediction = '';
    this.resetStablePrediction();
  }

  speakText() {
    if (!this.finalSentence) return;

    const speech = new SpeechSynthesisUtterance(this.finalSentence);
    speech.lang = 'en-US';
    window.speechSynthesis.speak(speech);
  }
}
