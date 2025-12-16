import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { GestureInterpreterComponent } from "./gesture-interpreter/gesture-interpreter.component";

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, GestureInterpreterComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
 
}
