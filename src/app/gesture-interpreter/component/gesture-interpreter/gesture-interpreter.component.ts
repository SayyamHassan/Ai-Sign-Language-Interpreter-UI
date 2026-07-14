import { Component, ElementRef, ViewChild, OnDestroy, AfterViewInit } from '@angular/core';
import { GestureInterpreterService, FrameLandmarks } from '../../service/gesture-interpreter.service';
import {
  Hands,
  Results,
  HAND_CONNECTIONS
} from '@mediapipe/hands';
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
gestureLocked = false;

lockedLeftHand: any[] = [];
lockedRightHand: any[] = [];

grammarTimer: any = null;

readonly GRAMMAR_DELAY = 700;

isGeneratingSentence = false;
readonly HAND_HOLD_MS = 0; // per-hand grace period before falling back to zeros

lastKnownLeftHand: any[] | null = null;
lastKnownLeftHandTime: number = 0;
lastKnownRightHand: any[] | null = null;
lastKnownRightHandTime: number = 0;

readonly MOVEMENT_THRESHOLD = 0.08;
  sentenceWords: string[] = [];
  finalSentence: string = '';

  isCameraRunning: boolean = false;
  isPredicting: boolean = false;
  isDarkMode: boolean = false;
  isMirrored: boolean = true;
  showPredictions: boolean = true;
  copiedSentence: boolean = false;
  lastInferenceMs: number = 0;
  lastInputVariant: string = '';
  lastPredictionAt: Date | null = null;
  displayedFrameCount: number = 0;
  sequenceProgressPercent: number = 0;
  readinessLabel: string = 'Camera paused';
  currentReadablePrediction: string = '';
  canUseCurrentPrediction: boolean = false;

  sequenceBuffer: FrameLandmarks[] = [];
  readonly SEQUENCE_LENGTH = 30;
 readonly MIN_SEQUENCE_FRAMES_FOR_PREDICTION = 30;
  readonly UI_STATE_UPDATE_INTERVAL_MS = 250;
readonly CANVAS_DRAW_INTERVAL_MS = 30;

  /*
    Stabilizer settings:
    - Confidence must be at least 30% for sentence output
    - Strong predictions can be added immediately
    - We still keep a short stabilizer for lower-confidence predictions
  */
  readonly MIN_ACCEPT_CONFIDENCE = 0.45;
  readonly REQUIRED_STABLE_COUNT = 2;
readonly PREDICTION_INTERVAL_MS =  120;

  lastApiCallTime: number = 0;

  stableCandidate: string = '';
  stableCandidateCount: number = 0;

  lastPrediction: string = '';
  lastPredictionTime: number = 0;
  readonly predictionCooldown = 5000;

  bestGestureCandidate: string = '';
  bestGestureConfidence: number = 0;
  bestGestureCount: number = 0;
  lastHandSeenTime: number = 0;
  lastUiStateUpdateTime: number = 0;
  lastCanvasDrawTime: number = 0;
  readonly HAND_LEFT_FINALIZE_DELAY_MS = 150;
  readonly HAND_TRACKING_GRACE_MS = 650;
  readonly STRONG_SINGLE_CONFIDENCE = 0.75;
  readonly IMMEDIATE_ACCEPT_CONFIDENCE = 0.80;

  readonly SIGN_PHRASE_OVERRIDES: Record<string, string> = {
    ME: 'i',
    MYSELF: 'i',
    YOU: 'you',
    YOUR: 'your',
    HE: 'he',
    SHE: 'she',
    WE: 'we',
    THEY: 'they',
    HELLO: 'hello',
    HI: 'hello',
    BYE: 'goodbye',
    THANKYOU: 'thank you',
    THANKS: 'thank you',
    ILOVEYOU: 'i love you',
    BED1: 'bed',
    BED2: 'bed',
    GREET1: 'greet',
    GREET2: 'greet',
    CARACCIDENT: 'car accident',
    WEWILLSEE: 'we will see',
    LETMESEE: 'let me see',
    SEESEE: 'see',
    GOODMORNING: 'good morning',
    GOODNIGHT: 'good night',
    GOODAFTERNOON: 'good afternoon',
    COCACOLA: 'coca cola',
    SUCKTHUMB: 'suck thumb',
    ONEWAY: 'one way'
  };

  readonly QUESTION_WORDS = new Set([
    'who',
    'what',
    'when',
    'where',
    'why',
    'how'
  ]);

  readonly BE_ADJECTIVES = new Set([
    'angry',
    'happy',
    'sad',
    'sick',
    'tired',
    'hungry',
    'thirsty',
    'busy',
    'afraid',
    'scared',
    'ready',
    'strong',
    'brave',
    'good',
    'bad',
    'fine'
  ]);

  readonly ACTION_WORDS = new Set([
    'go',
    'come',
    'want',
    'need',
    'like',
    'love',
    'have',
    'see',
    'hear',
    'eat',
    'drink',
    'sleep',
    'work',
    'study',
    'play',
    'help',
    'read',
    'write',
    'act',
    'learn',
    'speak'
  ]);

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
  this.canvas.width = 640;
  this.canvas.height = 480;
  this.ctx = this.canvas.getContext('2d')!;

  const script = document.createElement('script');
  script.src =
    'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js';

  script.onload = () => this.initMediaPipeHands();

  document.body.appendChild(script);
}
initMediaPipeHands() {

  this.hands = new Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  this.hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
  });

  this.hands.onResults((results: Results) => {
    this.onResults(results);
  });

  this.camera = new Camera(this.video, {
    onFrame: async () => {
      await this.hands.send({
        image: this.video
      });
    },

    width: 640,
    height: 480
  });

  this.camera.start();

  this.isCameraRunning = true;

  // Wait until video metadata is loaded
  this.video.onloadedmetadata = () => {

    this.canvas.width = this.video.videoWidth;
    this.canvas.height = this.video.videoHeight;

    console.log(
      "Canvas:",
      this.canvas.width,
      this.canvas.height
    );
  };
}
scheduleSentenceGeneration() {

  if (this.grammarTimer) {
    clearTimeout(this.grammarTimer);
  }

  this.grammarTimer = setTimeout(() => {

    this.generateSentence();

  }, this.GRAMMAR_DELAY);

}
generateSentence() {

  if (!this.sentenceWords.length) {
    return;
  }

  this.isGeneratingSentence = true;

  this.gestureService
    .generateSentence(this.sentenceWords)
    .subscribe({

      next: (res) => {

        this.finalSentence =
          res.completed_sentence;

        this.isGeneratingSentence = false;

      },

      error: () => {

        this.finalSentence =
          this.sentenceWords.join(" ");

        this.isGeneratingSentence = false;

      }

    });

}
  ngOnDestroy() {
    if (this.camera) {
      this.camera.stop();
    }
    if (this.hands) {
  this.hands.close();
}
  }

  startCamera() {
    if (this.camera) {
      this.camera.start();
      this.isCameraRunning = true;
      this.updateLightweightUiState(Date.now(), true);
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
    this.resetGestureCandidate();
    this.updateLightweightUiState(Date.now(), true);
  }

onResults(results: Results) {

  const now = performance.now();

  const hands = results.multiHandLandmarks || [];
  const handedness = results.multiHandedness || [];

  let leftHand: any[] | undefined;
  let rightHand: any[] | undefined;

  for (let i = 0; i < hands.length; i++) {

    const label = handedness[i]?.label;

    if (label === "Left") {
      leftHand = hands[i];
    } else if (label === "Right") {
      rightHand = hands[i];
    }
  }

  // ===========================
  // Gesture lock
  // ===========================

  if (this.gestureLocked) {

    const currentHands = [];

    if (leftHand) currentHands.push(leftHand);
    if (rightHand) currentHands.push(rightHand);

    if (!this.hasLargeMovement(currentHands)) {
      return;
    }

    console.log("New gesture detected");

    this.gestureLocked = false;

    this.sequenceBuffer = [];

    this.resetStablePrediction();

    this.resetGestureCandidate();
  }

  this.addFrameToSequence(results, now);

  if (now - this.lastCanvasDrawTime < this.CANVAS_DRAW_INTERVAL_MS) {
    return;
  }

  this.lastCanvasDrawTime = now;

  this.ctx.clearRect(
    0,
    0,
    this.canvas.width,
    this.canvas.height
  );

  if (leftHand) {

    // @ts-ignore
    window.drawConnectors(
      this.ctx,
      leftHand,
      HAND_CONNECTIONS,
      {
        color: "#00ff00",
        lineWidth: 2
      }
    );

    // @ts-ignore
    window.drawLandmarks(
      this.ctx,
      leftHand,
      {
        color: "#00ff00"
      }
    );

  }

  if (rightHand) {

    // @ts-ignore
    window.drawConnectors(
      this.ctx,
      rightHand,
      HAND_CONNECTIONS,
      {
        color: "#ffff00",
        lineWidth: 2
      }
    );

    // @ts-ignore
    window.drawLandmarks(
      this.ctx,
      rightHand,
      {
        color: "#ffff00"
      }
    );

  }

}

hasVisibleHand(results: any): boolean {

  return (results.multiHandLandmarks?.length ?? 0) > 0;

}
hasLargeMovement(currentHands: any[]): boolean {

  if (
    this.lockedLeftHand.length === 0 &&
    this.lockedRightHand.length === 0
  ) {

    this.lockedLeftHand = currentHands[0] || [];
    this.lockedRightHand = currentHands[1] || [];

    return false;
  }

  let movement = 0;
  let count = 0;

  for (let h = 0; h < currentHands.length; h++) {

    const current = currentHands[h];

    const previous =
      h === 0 ? this.lockedLeftHand : this.lockedRightHand;

    if (!current || !previous || previous.length !== 21)
      continue;

    for (let i = 0; i < 21; i++) {

      movement += Math.abs(current[i].x - previous[i].x);
      movement += Math.abs(current[i].y - previous[i].y);

      count += 2;
    }
  }

  movement /= Math.max(count, 1);

  if (movement > this.MOVEMENT_THRESHOLD) {

    this.lockedLeftHand = currentHands[0] || [];
    this.lockedRightHand = currentHands[1] || [];

    return true;
  }

  return false;
}
 addFrameToSequence(results: any, currentTime: number = Date.now()) {

  const hands = results.multiHandLandmarks || [];
  const handedness = results.multiHandedness || [];

  let leftHand: any[] | undefined;
  let rightHand: any[] | undefined;

  for (let i = 0; i < hands.length; i++) {

    const label = handedness[i]?.label;

    if (label === 'Left') {
      leftHand = hands[i];
    }

    if (label === 'Right') {
      rightHand = hands[i];
    }
  }

  // Update or hold LEFT hand
  // Match training extraction.
// If MediaPipe misses the hand, send zeros.
// EXACTLY SAME AS TRAINING

if (leftHand) {
  this.lastKnownLeftHand = leftHand;
  this.lastKnownLeftHandTime = currentTime;
}

if (rightHand) {
  this.lastKnownRightHand = rightHand;
  this.lastKnownRightHandTime = currentTime;
}

  if (!leftHand && !rightHand) {

    this.tryFinalizeGestureCandidate(currentTime);

   
this.sequenceBuffer = [];

    this.detectedText = 'Show your hand...';
    this.confidence = 0;

    this.sequenceBuffer = [];

    this.resetStablePrediction();

    this.updateLightweightUiState(currentTime, true);

    return;
  }

  this.lastHandSeenTime = currentTime;

  const frame: FrameLandmarks = {

    left_hand: this.convertHandLandmarks(leftHand),

    right_hand: this.convertHandLandmarks(rightHand)

  };

 this.sequenceBuffer.push(frame);

// Do not keep sliding forever.
// Wait until we collect exactly 30 frames for one gesture.
if (this.sequenceBuffer.length > this.SEQUENCE_LENGTH) {
  this.sequenceBuffer = this.sequenceBuffer.slice(
    this.sequenceBuffer.length - this.SEQUENCE_LENGTH
  );
}

  const canPredict =
    this.sequenceBuffer.length >= this.MIN_SEQUENCE_FRAMES_FOR_PREDICTION &&
    !this.isPredicting &&
    currentTime - this.lastApiCallTime >= this.PREDICTION_INTERVAL_MS;

  this.updateLightweightUiState(currentTime);

  if (canPredict) {

    this.lastApiCallTime = currentTime;

    this.logSequenceHandCoverage();

  const validFrames = this.sequenceBuffer.filter(frame => {

    const left =
        frame.left_hand.some(p => p.x || p.y || p.z);

    const right =
        frame.right_hand.some(p => p.x || p.y || p.z);

    return left || right;
});

if (validFrames.length >= 25) {
   const inputSequence = this.sequenceBuffer.slice(-30);

this.sendSequenceToBackend(inputSequence);
}
  }
}
logSequenceHandCoverage() {
  let leftCount = 0;
  let rightCount = 0;
  let bothCount = 0;

  for (const frame of this.sequenceBuffer) {
    const hasLeft = frame.left_hand.some(p => p.x !== 0 || p.y !== 0 || p.z !== 0);
    const hasRight = frame.right_hand.some(p => p.x !== 0 || p.y !== 0 || p.z !== 0);

    if (hasLeft) leftCount++;
    if (hasRight) rightCount++;
    if (hasLeft && hasRight) bothCount++;
  }

  console.log(
    `[HAND COVERAGE] frames=${this.sequenceBuffer.length} ` +
    `left=${leftCount} right=${rightCount} both=${bothCount}`
  );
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
this.lastApiCallTime = performance.now();
    this.updateLightweightUiState(performance.now(), true);

    this.gestureService.detectGesture(frames).subscribe({
      next: (res) => {
         
        const predictedGesture = res.gesture || '';
        const confidenceValue = res.confidence || 0;
        const blockedGestures = [
        'GAY',
        'LESBIAN',
        'VAGINA'
      ];

      if (blockedGestures.includes(predictedGesture.toUpperCase())) {

        console.log("Blocked gesture:", predictedGesture);

        this.isPredicting = false;
        this.updateLightweightUiState(Date.now(), true);
        return;
      }

        this.confidence = confidenceValue;
        this.topPredictions = res.top5 || res.top_predictions || [];
        this.lastInferenceMs = res.inference_time_ms || 0;
        this.lastInputVariant = res.input_variant || '';
        this.lastPredictionAt = new Date();

        if (!predictedGesture) {
          this.detectedText = 'Detecting...';
          this.resetStablePrediction();
          this.isPredicting = false;
          this.updateLightweightUiState(Date.now(), true);
          return;
        }

        this.detectedText = predictedGesture;

      if (confidenceValue >= this.IMMEDIATE_ACCEPT_CONFIDENCE) {

  this.addWordToSentence(predictedGesture);
  this.sequenceBuffer = [];
this.sequenceBuffer = [];

  this.gestureLocked = true;

  this.resetStablePrediction();

  this.resetGestureCandidate();

  this.isPredicting = false;

  this.updateLightweightUiState(Date.now(), true);

  return;
}

        this.updateGestureCandidate(predictedGesture, confidenceValue);

        if (confidenceValue >= this.IMMEDIATE_ACCEPT_CONFIDENCE) {
          this.addWordToSentence(predictedGesture);
            this.sequenceBuffer = [];
             this.gestureLocked = true;
          this.resetStablePrediction();
          this.resetGestureCandidate();
          this.isPredicting = false;
          this.updateLightweightUiState(Date.now(), true);
          return;
        }

        this.handleStablePrediction(predictedGesture);

        this.isPredicting = false;
        this.updateLightweightUiState(Date.now(), true);
      },
      error: (err) => {
        console.error('Detection error:', err);
        this.detectedText = 'Backend error';
        this.isPredicting = false;
        this.updateLightweightUiState(Date.now(), true);
      }
    });
  }

  resetStablePrediction() {
    this.stableCandidate = '';
    this.stableCandidateCount = 0;
  }

  resetGestureCandidate() {
    this.bestGestureCandidate = '';
    this.bestGestureConfidence = 0;
    this.bestGestureCount = 0;
  }

  updateGestureCandidate(word: string, confidenceValue: number) {
    if (word === this.bestGestureCandidate) {
      this.bestGestureCount++;
      this.bestGestureConfidence = Math.max(
        this.bestGestureConfidence,
        confidenceValue
      );
      return;
    }

    if (
      !this.bestGestureCandidate ||
      confidenceValue >= this.bestGestureConfidence
    ) {
      this.bestGestureCandidate = word;
      this.bestGestureConfidence = confidenceValue;
      this.bestGestureCount = 1;
    }
  }

  tryFinalizeGestureCandidate(currentTime: number) {
    if (!this.bestGestureCandidate || !this.lastHandSeenTime) {
      return;
    }

    if (currentTime - this.lastHandSeenTime < this.HAND_LEFT_FINALIZE_DELAY_MS) {
      return;
    }

    const isStableCandidate =
      this.bestGestureCount >= this.REQUIRED_STABLE_COUNT &&
      this.bestGestureConfidence >= this.MIN_ACCEPT_CONFIDENCE;

    const isStrongSingleCandidate =
      this.bestGestureConfidence >= this.STRONG_SINGLE_CONFIDENCE;

 if (isStableCandidate || isStrongSingleCandidate) {

    const added = this.addWordToSentence(
        this.bestGestureCandidate
    );

    if (added) {

        // Prepare for next gesture
        this.sequenceBuffer = [];

        this.gestureLocked = true;
    }
}

this.resetGestureCandidate();
  }

 handleStablePrediction(word: string) {

  // If gesture already locked, ignore
  if (this.gestureLocked) {
    return;
  }

  if (word === this.stableCandidate) {
    this.stableCandidateCount++;
  } else {
    this.stableCandidate = word;
    this.stableCandidateCount = 1;
  }

  if (this.stableCandidateCount >= this.REQUIRED_STABLE_COUNT) {

    const added = this.addWordToSentence(word);

    if (added) {
      this.sequenceBuffer = [];
      this.gestureLocked = true;
    }

    this.resetStablePrediction();
    this.resetGestureCandidate();
  }
}
  addWordToSentence(word: string): boolean {
    const currentTime = Date.now();
    const sentenceWord = this.normalizeSignLabel(word);

    if (!sentenceWord) {
      return false;
    }

    if (
      sentenceWord !== this.lastPrediction ||
      currentTime - this.lastPredictionTime > this.predictionCooldown
    ) {
      this.sentenceWords.push(sentenceWord);
     this.scheduleSentenceGeneration();
      this.copiedSentence = false;
this.lastPrediction = sentenceWord;
this.lastPredictionTime = currentTime;

// Ready for next gesture
this.sequenceBuffer = [];

return true;
    }

    return false;
  }

  normalizeSignLabel(label: string): string {
    const rawLabel = (label || '').trim().toUpperCase();

    if (!rawLabel) {
      return '';
    }

    const override = this.SIGN_PHRASE_OVERRIDES[rawLabel];

    if (override) {
      return override;
    }

    return rawLabel
      .replace(/\d+$/g, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  buildReadableSentence(words: string[]): string {
    const cleanedWords = this.cleanSentenceWords(words);

    if (cleanedWords.length === 0) {
      return '';
    }

    const generatedSentence = this.generateEnglishSentence(cleanedWords);
    return this.formatSentence(generatedSentence);
  }

  cleanSentenceWords(words: string[]): string[] {
    const cleanedWords: string[] = [];

    for (const word of words) {
      const normalizedWord = word
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');

      if (!normalizedWord) {
        continue;
      }

      const previousWord = cleanedWords[cleanedWords.length - 1];

      if (previousWord === normalizedWord) {
        continue;
      }

      cleanedWords.push(normalizedWord);
    }

    return cleanedWords;
  }

  generateEnglishSentence(words: string[]): string {
    const phrase = words.join(' ');

    if (words.length === 1) {
      return phrase;
    }

    if (phrase === 'i love you' || phrase === 'thank you') {
      return phrase;
    }

    const firstWord = words[0];
    const secondWord = words[1];

    if (this.QUESTION_WORDS.has(firstWord)) {
      return `${phrase}?`;
    }

    if (firstWord === 'hello' || firstWord === 'goodbye') {
      return phrase;
    }

    if (firstWord === 'i' && this.BE_ADJECTIVES.has(secondWord)) {
      return `i am ${words.slice(1).join(' ')}`;
    }

    if (['he', 'she'].includes(firstWord) && this.BE_ADJECTIVES.has(secondWord)) {
      return `${firstWord} is ${words.slice(1).join(' ')}`;
    }

    if (['you', 'we', 'they'].includes(firstWord) && this.BE_ADJECTIVES.has(secondWord)) {
      return `${firstWord} are ${words.slice(1).join(' ')}`;
    }

    if (firstWord === 'i' && this.ACTION_WORDS.has(secondWord)) {
      return `i ${words.slice(1).join(' ')}`;
    }

    if (['he', 'she'].includes(firstWord) && this.ACTION_WORDS.has(secondWord)) {
      return `${firstWord} ${this.toThirdPersonVerb(secondWord)} ${words.slice(2).join(' ')}`;
    }

    if (['you', 'we', 'they'].includes(firstWord) && this.ACTION_WORDS.has(secondWord)) {
      return `${firstWord} ${words.slice(1).join(' ')}`;
    }

    if (this.BE_ADJECTIVES.has(firstWord)) {
      return `i am ${phrase}`;
    }

    if (this.ACTION_WORDS.has(firstWord)) {
      return `please ${phrase}`;
    }

    return phrase;
  }

  toThirdPersonVerb(verb: string): string {
    if (verb.endsWith('y')) {
      return `${verb.slice(0, -1)}ies`;
    }

    if (
      verb.endsWith('s') ||
      verb.endsWith('sh') ||
      verb.endsWith('ch') ||
      verb.endsWith('x') ||
      verb.endsWith('z')
    ) {
      return `${verb}es`;
    }

    return `${verb}s`;
  }

  formatSentence(sentence: string): string {
    const trimmedSentence = sentence
      .replace(/\s+/g, ' ')
      .trim();

    if (!trimmedSentence) {
      return '';
    }

    const capitalized =
      trimmedSentence.charAt(0).toUpperCase() + trimmedSentence.slice(1);

    const pronounFixed = capitalized.replace(/\bi\b/g, 'I');

    if (/[.!?]$/.test(pronounFixed)) {
      return pronounFixed;
    }

    return `${pronounFixed}.`;
  }

  removeLastWord() {
    this.sentenceWords.pop();
    this.finalSentence = this.buildReadableSentence(this.sentenceWords);
    this.lastPrediction = this.sentenceWords[this.sentenceWords.length - 1] || '';
    this.lastPredictionTime = 0;
    this.copiedSentence = false;
    this.scheduleSentenceGeneration();
  }

  clearSentence() {
    this.sentenceWords = [];
    this.finalSentence = '';
    this.detectedText = '';
    this.confidence = 0;
    this.topPredictions = [];
    this.lastPrediction = '';
    this.copiedSentence = false;
    this.resetStablePrediction();
    this.resetGestureCandidate();
    this.sequenceBuffer = [];

this.lockedLeftHand = [];
this.lockedRightHand = [];

this.lastKnownLeftHand = null;
this.lastKnownRightHand = null;

this.lastKnownLeftHandTime = 0;
this.lastKnownRightHandTime = 0;

this.gestureLocked = false;
    this.updateLightweightUiState(Date.now(), true);
    if (this.grammarTimer) {
    clearTimeout(this.grammarTimer);
}
  }

  addCurrentPrediction() {
    if (!this.canUseCurrentPrediction) {
      return;
    }

    this.addWordToSentence(this.detectedText);
  }

  canAddCurrentPrediction(): boolean {
    const blockedLabels = [
      '',
      'Show your hand...',
      'Detecting...',
      'Backend error',
      'Perform a hand gesture...'
    ];

    return !blockedLabels.includes(this.detectedText) &&
      this.confidence >= this.MIN_ACCEPT_CONFIDENCE;
  }

  updateLightweightUiState(currentTime: number = Date.now(), force: boolean = false) {
    if (
      !force &&
      currentTime - this.lastUiStateUpdateTime < this.UI_STATE_UPDATE_INTERVAL_MS
    ) {
      return;
    }

    this.displayedFrameCount = Math.min(
      this.sequenceBuffer.length,
      this.MIN_SEQUENCE_FRAMES_FOR_PREDICTION
    );

    this.sequenceProgressPercent = Math.min(
      100,
      (this.displayedFrameCount / this.MIN_SEQUENCE_FRAMES_FOR_PREDICTION) * 100
    );

    if (!this.isCameraRunning) {
      this.readinessLabel = 'Camera paused';
    } else if (this.isPredicting) {
      this.readinessLabel = 'Predicting';
    } else if (this.displayedFrameCount < this.MIN_SEQUENCE_FRAMES_FOR_PREDICTION) {
      this.readinessLabel = 'Collecting frames';
    } else {
      this.readinessLabel = 'Ready';
    }

    this.canUseCurrentPrediction = this.canAddCurrentPrediction();
    this.currentReadablePrediction = this.canUseCurrentPrediction
      ? this.normalizeSignLabel(this.detectedText)
      : '';
    this.lastUiStateUpdateTime = currentTime;
  }

  async copySentence() {
    if (!this.finalSentence) {
      return;
    }

    try {
      await navigator.clipboard.writeText(this.finalSentence);
      this.copiedSentence = true;
      window.setTimeout(() => {
        this.copiedSentence = false;
      }, 1800);
    } catch (error) {
      console.error('Copy failed:', error);
    }
  }

  toggleTheme() {
    this.isDarkMode = !this.isDarkMode;
  }

  toggleMirror() {
    this.isMirrored = !this.isMirrored;
  }

  togglePredictions() {
    this.showPredictions = !this.showPredictions;
  }

  openFullscreen() {
    const cameraElement = this.cameraWrapperRef?.nativeElement;

    if (!cameraElement || !cameraElement.requestFullscreen) {
      return;
    }

    cameraElement.requestFullscreen();
  }

  takeSnapshot() {
    if (!this.video || !this.canvas) {
      return;
    }

    const snapshotCanvas = document.createElement('canvas');
    snapshotCanvas.width = this.canvas.width || this.video.videoWidth;
    snapshotCanvas.height = this.canvas.height || this.video.videoHeight;

    const snapshotContext = snapshotCanvas.getContext('2d');

    if (!snapshotContext) {
      return;
    }

    snapshotContext.drawImage(
      this.video,
      0,
      0,
      snapshotCanvas.width,
      snapshotCanvas.height
    );
    snapshotContext.drawImage(
      this.canvas,
      0,
      0,
      snapshotCanvas.width,
      snapshotCanvas.height
    );

    const link = document.createElement('a');
    link.href = snapshotCanvas.toDataURL('image/png');
    link.download = `sign-snapshot-${Date.now()}.png`;
    link.click();
  }

  speakText() {
    if (!this.finalSentence) return;

    const speech = new SpeechSynthesisUtterance(this.finalSentence);
    speech.lang = 'en-US';
    window.speechSynthesis.speak(speech);
  }
}