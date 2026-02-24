import {LitElement, css, html} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {Analyser} from './analyser';

@customElement('gdm-live-audio-visuals-2d')
export class GdmLiveAudioVisuals2D extends LitElement {
  private inputAnalyser!: Analyser;
  private outputAnalyser!: Analyser;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private animationId: number = 0;

  private _outputNode!: AudioNode;
  @property()
  set outputNode(node: AudioNode) {
    this._outputNode = node;
    this.outputAnalyser = new Analyser(this._outputNode);
  }
  get outputNode() { return this._outputNode; }

  private _inputNode!: AudioNode;
  @property()
  set inputNode(node: AudioNode) {
    this._inputNode = node;
    this.inputAnalyser = new Analyser(this._inputNode);
  }
  get inputNode() { return this._inputNode; }

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      position: absolute;
      inset: 0;
      overflow: hidden;
    }
    canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
  `;

  firstUpdated() {
    this.canvas = this.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.startAnimation();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this.animationId);
  }

  private resize() {
    const rect = this.getBoundingClientRect();
    this.canvas.width = rect.width * window.devicePixelRatio;
    this.canvas.height = rect.height * window.devicePixelRatio;
    this.ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  }

  private startAnimation = () => {
    this.animationId = requestAnimationFrame(this.startAnimation);
    this.draw();
  };

  private draw() {
    if (!this.inputAnalyser || !this.outputAnalyser) return;

    this.inputAnalyser.update();
    this.outputAnalyser.update();

    const width = this.canvas.width / window.devicePixelRatio;
    const height = this.canvas.height / window.devicePixelRatio;

    // Background gradient
    const bgGradient = this.ctx.createRadialGradient(
      width / 2, height / 2, 0,
      width / 2, height / 2, Math.max(width, height) / 1.5
    );
    bgGradient.addColorStop(0, '#0a002a'); // Deep dark blue
    bgGradient.addColorStop(1, '#000000'); // Black edges
    
    this.ctx.fillStyle = bgGradient;
    this.ctx.fillRect(0, 0, width, height);

    const inputData = this.inputAnalyser.data;
    const outputData = this.outputAnalyser.data;

    const inputVol = Array.from(inputData).reduce((a, b) => a + b, 0) / inputData.length / 255;
    const outputVol = Array.from(outputData).reduce((a, b) => a + b, 0) / outputData.length / 255;

    const time = performance.now() * 0.001;
    const combinedVol = Math.max(inputVol, outputVol);

    // Draw abstract wavy circles
    this.drawAbstractWaves(width / 2, height / 2, combinedVol, time);
  }

  private drawAbstractWaves(centerX: number, centerY: number, volume: number, time: number) {
    const baseRadius = Math.min(centerX, centerY) * 0.4 + volume * 60;
    const layers = 40; // Increased from 5
    const colors = [
      'rgba(236, 72, 153, 0.4)', // Pink
      'rgba(168, 85, 247, 0.3)', // Purple
      'rgba(249, 115, 22, 0.2)', // Orange
      'rgba(255, 255, 255, 0.15)', // White/Light
      'rgba(59, 130, 246, 0.2)'  // Blue
    ];

    this.ctx.save();
    this.ctx.translate(centerX, centerY);
    
    // Add a subtle glow to the whole thing
    this.ctx.shadowBlur = 15 * (0.5 + volume);
    this.ctx.shadowColor = 'rgba(236, 72, 153, 0.3)';

    // Draw a background "web" of very thin lines
    this.ctx.beginPath();
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    this.ctx.lineWidth = 0.2;
    for (let i = 0; i < 100; i++) {
      const angle1 = (i / 100) * Math.PI * 2;
      const angle2 = angle1 + Math.PI * 0.5 + Math.sin(time + i) * 0.5;
      const r1 = baseRadius * 0.5;
      const r2 = baseRadius * 1.5;
      this.ctx.moveTo(Math.cos(angle1) * r1, Math.sin(angle1) * r1);
      this.ctx.lineTo(Math.cos(angle2) * r2, Math.sin(angle2) * r2);
    }
    this.ctx.stroke();

    for (let l = 0; l < layers; l++) {
      const layerOffset = l * 0.1;
      const layerColor = colors[l % colors.length];
      const layerVolume = volume * (1 + l * 0.05);
      
      this.ctx.beginPath();
      this.ctx.strokeStyle = layerColor;
      this.ctx.lineWidth = 0.5 + (l % 3) * 0.2;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';

      const segments = 240; // Increased for detail
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        
        // More complex noise for the wavy effect
        const noise = 
          Math.sin(angle * (2 + l % 5) + time * (0.5 + layerOffset) + layerOffset) * 20 +
          Math.sin(angle * 8 - time * 0.4 + l) * 15 +
          Math.cos(angle * 12 + time * 1.2) * 10;
        
        // React to volume
        const dynamicR = baseRadius + noise * (0.8 + layerVolume * 4);
        
        const x = Math.cos(angle) * dynamicR;
        const y = Math.sin(angle) * dynamicR;
        
        if (i === 0) {
          this.ctx.moveTo(x, y);
        } else {
          this.ctx.lineTo(x, y);
        }
      }
      this.ctx.closePath();
      this.ctx.stroke();

      // Denser secondary "string" lines
      if (volume > 0.02) {
        this.ctx.beginPath();
        this.ctx.globalAlpha = 0.1;
        this.ctx.lineWidth = 0.3;
        for (let i = 0; i <= segments; i += 4) {
          const angle = (i / segments) * Math.PI * 2;
          const noise = Math.sin(angle * 6 + time * 1.5 + l) * 25;
          const r1 = baseRadius + noise;
          const r2 = baseRadius + noise + (40 + l) * volume;
          
          this.ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
          this.ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2);
        }
        this.ctx.stroke();
        this.ctx.globalAlpha = 1.0;
      }
    }

    this.ctx.restore();
  }

  render() {
    return html`<canvas></canvas>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'gdm-live-audio-visuals-2d': GdmLiveAudioVisuals2D;
  }
}
