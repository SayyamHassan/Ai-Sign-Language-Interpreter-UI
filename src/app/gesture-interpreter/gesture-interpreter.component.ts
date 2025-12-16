import { Component, ElementRef, ViewChild } from '@angular/core';

@Component({
  selector: 'app-gesture-interpreter',
  standalone: true,
  imports: [],
  templateUrl: './gesture-interpreter.component.html',
  styleUrl: './gesture-interpreter.component.css'
})
export class GestureInterpreterComponent {
detectedText: string = "";

   @ViewChild('video', { static: false }) videoRef!: ElementRef<HTMLVideoElement>;
   video!: HTMLVideoElement;
 stream: MediaStream | null = null;
  ngOnInit() {
    this.startCamera();
  }

  // Start Camera
  async startCamera() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: true });
      this.videoRef.nativeElement.srcObject = this.stream;
    } catch (err) {
      console.error("Camera start error:", err);
    }
  }

  stopCamera() {
  if (this.stream) {
    this.stream.getTracks().forEach(track => track.stop());  // <-- IMPORTANT
    this.stream = null;
  }

  if (this.video) {
    this.video.pause();
    this.video.srcObject = null;
  }
}

  // BACKEND se detected result yaha set hoga
  updateDetectedText(text: string) {
    this.detectedText = text;
  }

  // Speech output
  speakText() {
    const speech = new SpeechSynthesisUtterance(this.detectedText);
    speech.lang = 'en-US';
    window.speechSynthesis.speak(speech);
  }
}
