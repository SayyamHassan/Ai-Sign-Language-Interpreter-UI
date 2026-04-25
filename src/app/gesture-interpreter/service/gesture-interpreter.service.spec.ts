import { TestBed } from '@angular/core/testing';

import { GestureInterpreterService } from './gesture-interpreter.service';

describe('GestureInterpreterService', () => {
  let service: GestureInterpreterService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GestureInterpreterService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
