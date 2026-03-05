import {LitElement, css, html} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import mermaid from 'mermaid';

interface WhiteboardElement {
  type: 'image' | 'text' | 'mindmap';
  url?: string;
  text?: string;
  prompt?: string;
  x: number;
  y: number;
  id: string;
}

@customElement('gdm-whiteboard')
export class GdmWhiteboard extends LitElement {
  @property({type: Array}) elements: WhiteboardElement[] = [];
  @state() private selectedElement: WhiteboardElement | null = null;
  @state() private draggingId: string | null = null;
  @state() private dragOffset = { x: 0, y: 0 };
  @state() private isDrawingMode = false;
  private isDrawing = false;
  private lastX = 0;
  private lastY = 0;

  constructor() {
    super();
    mermaid.initialize({ startOnLoad: false, theme: 'dark' });
  }

  updated(changedProperties: Map<string, any>) {
    if (changedProperties.has('elements')) {
      this.renderMermaidDiagrams();
    }
  }

  private async renderMermaidDiagrams() {
    await this.updateComplete;
    const mermaidElements = this.shadowRoot?.querySelectorAll('.mermaid-container');
    if (!mermaidElements) return;

    for (const el of Array.from(mermaidElements)) {
      const id = el.getAttribute('data-id');
      const syntax = el.getAttribute('data-syntax');
      if (id && syntax && !el.hasAttribute('data-rendered')) {
        try {
          const { svg } = await mermaid.render(`mermaid-${id}`, syntax);
          el.innerHTML = svg;
          el.setAttribute('data-rendered', 'true');
        } catch (err) {
          console.error('Mermaid rendering failed:', err);
          el.innerHTML = `<div style="color: #ef4444; padding: 1rem;">Failed to render mindmap</div>`;
        }
      }
    }
  }

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      background: #121212;
      border-left: 1px solid #333;
      overflow: hidden;
      box-sizing: border-box;
      position: relative;
    }

    .blackboard-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem;
      background: rgba(18, 18, 18, 0.8);
      backdrop-filter: blur(4px);
      border-bottom: 1px solid #333;
      position: sticky;
      top: 0;
      z-index: 20;
    }

    @media (min-width: 769px) {
      .blackboard-header {
        padding: 1.5rem 2rem;
      }
    }

    .blackboard-container {
      position: relative;
      width: 100%;
      height: calc(100% - 60px);
      overflow: auto;
      background-image: 
        linear-gradient(#333 1px, transparent 1px),
        linear-gradient(90deg, #333 1px, transparent 1px);
      background-size: 40px 40px;
    }

    .drawing-canvas {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 5;
      pointer-events: none;
    }

    .drawing-canvas.active {
      pointer-events: auto;
      cursor: crosshair;
      z-index: 100;
    }

    @media (min-width: 769px) {
      .blackboard-container {
        height: calc(100% - 80px);
      }
    }

    .text-card {
      position: absolute;
      background: #1e1e1e;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
      padding: 1.5rem;
      border: 1px solid #333;
      width: 300px;
      max-height: 400px;
      overflow-y: auto;
      user-select: text;
      cursor: grab;
      touch-action: none;
      color: #e0e0e0;
      font-family: 'Inter', sans-serif;
      font-size: 0.9375rem;
      line-height: 1.6;
      white-space: pre-wrap;
      z-index: 10;
    }

    .mindmap-card {
      position: absolute;
      background: #1e1e1e;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
      padding: 1.5rem;
      border: 1px solid #333;
      min-width: 400px;
      max-width: 800px;
      user-select: none;
      cursor: grab;
      touch-action: none;
      z-index: 10;
    }

    .mindmap-card:active {
      cursor: grabbing;
      z-index: 50;
    }

    .mindmap-card h3 {
      margin: 0 0 1rem 0;
      font-size: 1rem;
      color: #10b981;
      border-bottom: 1px solid #333;
      padding-bottom: 0.5rem;
      font-family: 'Inter', sans-serif;
    }

    .mermaid-container {
      width: 100%;
      overflow: auto;
      display: flex;
      justify-content: center;
    }

    .mermaid-container svg {
      max-width: 100%;
      height: auto;
    }

    .text-card:active {
      cursor: grabbing;
      z-index: 50;
    }

    .text-card h3 {
      margin: 0 0 1rem 0;
      font-size: 1rem;
      color: #3b82f6;
      border-bottom: 1px solid #333;
      padding-bottom: 0.5rem;
    }

    .image-card {
      position: absolute;
      background: #1e1e1e;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
      overflow: hidden;
      transition: box-shadow 0.3s ease, transform 0.1s ease;
      border: 1px solid #333;
      display: flex;
      flex-direction: column;
      width: 180px;
      user-select: none;
      cursor: grab;
      touch-action: none;
    }

    @media (min-width: 769px) {
      .image-card {
        width: 240px;
      }
    }

    .image-card:active {
      cursor: grabbing;
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.15);
      z-index: 50;
    }

    .image-card:hover {
      box-shadow: 0 6px 25px rgba(0, 0, 0, 0.12);
    }

    .image-wrapper {
      width: 100%;
      aspect-ratio: 1;
      background: #2a2a2a;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .prompt-overlay {
      padding: 1rem;
      background: #1e1e1e;
      border-top: 1px solid #333;
    }

    .prompt-text {
      font-family: 'Inter', sans-serif;
      font-size: 0.8125rem;
      color: #e0e0e0;
      line-height: 1.4;
      margin: 0;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    h2 {
      font-family: 'Inter', sans-serif;
      font-weight: 600;
      color: #ffffff;
      margin: 0;
      font-size: 1.25rem;
    }

    .clear-btn {
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: white;
      padding: 0.5rem 1rem;
      border-radius: 9999px;
      font-family: 'Inter', sans-serif;
      font-size: 0.75rem;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      transition: all 0.2s ease;
      backdrop-filter: blur(8px);
    }

    .clear-btn:hover {
      background: rgba(255, 255, 255, 0.2);
      border-color: rgba(255, 255, 255, 0.3);
      transform: translateY(-1px);
    }

    .loading-spinner {
      width: 24px;
      height: 24px;
      border: 3px solid #e5e7eb;
      border-top-color: #3b82f6;
      border-radius: 50%;
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(0, 0, 0, 0.9);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      cursor: zoom-out;
      padding: 2rem;
      box-sizing: border-box;
      backdrop-filter: blur(8px);
    }

    .modal-content {
      max-width: 90%;
      max-height: 90%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1.5rem;
    }

    .modal-image {
      max-width: 100%;
      max-height: 80vh;
      border-radius: 8px;
      box-shadow: 0 0 40px rgba(0, 0, 0, 0.5);
      object-fit: contain;
    }

    .modal-prompt {
      color: white;
      font-family: 'Inter', sans-serif;
      font-size: 1.125rem;
      text-align: center;
      max-width: 600px;
      line-height: 1.6;
      margin: 0;
    }
  `;

  private openModal(el: WhiteboardElement) {
    if (this.draggingId || el.type === 'text') return;
    this.selectedElement = el;
  }

  private closeModal() {
    this.selectedElement = null;
  }

  private handleClear() {
    this.dispatchEvent(new CustomEvent('clear-elements', { bubbles: true, composed: true }));
  }

  private handleDownload() {
    this.dispatchEvent(new CustomEvent('download-transcript', { bubbles: true, composed: true }));
  }

  private handleImageUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = (event.target?.result as string).split(',')[1];
        this.dispatchEvent(new CustomEvent('image-uploaded', {
          detail: { base64, mimeType: file.type },
          bubbles: true,
          composed: true
        }));
      };
      reader.readAsDataURL(file);
    }
    input.value = '';
  }

  private toggleDrawingMode() {
    this.isDrawingMode = !this.isDrawingMode;
    if (this.isDrawingMode) {
      this.initCanvas();
    }
  }

  private initCanvas() {
    setTimeout(() => {
      const canvas = this.shadowRoot?.querySelector('.drawing-canvas') as HTMLCanvasElement;
      if (canvas) {
        const container = this.shadowRoot?.querySelector('.blackboard-container');
        if (container) {
          canvas.width = Math.max(container.clientWidth, 2000);
          canvas.height = Math.max(container.clientHeight, 2000);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#ffffff';
          }
        }
      }
    }, 0);
  }

  private startDrawing(e: MouseEvent | TouchEvent) {
    if (!this.isDrawingMode) return;
    e.preventDefault();
    this.isDrawing = true;
    const canvas = this.shadowRoot?.querySelector('.drawing-canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const isTouch = 'touches' in e;
    const clientX = isTouch ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = isTouch ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;
    
    this.lastX = clientX - rect.left;
    this.lastY = clientY - rect.top;
  }

  private draw(e: MouseEvent | TouchEvent) {
    if (!this.isDrawing || !this.isDrawingMode) return;
    e.preventDefault();
    
    const canvas = this.shadowRoot?.querySelector('.drawing-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const isTouch = 'touches' in e;
    const clientX = isTouch ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = isTouch ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;
    
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(this.lastX, this.lastY);
    ctx.lineTo(x, y);
    ctx.stroke();

    this.lastX = x;
    this.lastY = y;
  }

  private stopDrawing() {
    this.isDrawing = false;
  }

  private clearCanvas() {
    const canvas = this.shadowRoot?.querySelector('.drawing-canvas') as HTMLCanvasElement;
    const ctx = canvas?.getContext('2d');
    if (ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  private recognizeHandwriting() {
    const canvas = this.shadowRoot?.querySelector('.drawing-canvas') as HTMLCanvasElement;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const pixelBuffer = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
    const hasContent = pixelBuffer.some(color => color !== 0);
    
    if (!hasContent) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext('2d');
    if (tempCtx) {
      tempCtx.fillStyle = '#121212';
      tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
      tempCtx.drawImage(canvas, 0, 0);
      
      const dataUrl = tempCanvas.toDataURL('image/png');
      const base64 = dataUrl.split(',')[1];
      
      this.dispatchEvent(new CustomEvent('recognize-handwriting', {
        detail: { base64, mimeType: 'image/png' },
        bubbles: true,
        composed: true
      }));
      
      this.clearCanvas();
      this.isDrawingMode = false;
    }
  }

  private onMouseDown(e: MouseEvent | TouchEvent, el: WhiteboardElement) {
    if ((e.target as HTMLElement).tagName === 'BUTTON' || (e.target as HTMLElement).closest('.text-card') && window.getSelection()?.toString()) return;
    
    this.draggingId = el.id;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    
    const isTouch = 'touches' in e;
    const clientX = isTouch ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = isTouch ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;

    this.dragOffset = {
      x: clientX - rect.left,
      y: clientY - rect.top
    };

    const moveEvent = isTouch ? 'touchmove' : 'mousemove';
    const upEvent = isTouch ? 'touchend' : 'mouseup';

    window.addEventListener(moveEvent, this.onMouseMove as any);
    window.addEventListener(upEvent, this.onMouseUp as any);
  }

  private onMouseMove = (e: MouseEvent | TouchEvent) => {
    if (!this.draggingId) return;

    const container = this.shadowRoot?.querySelector('.blackboard-container');
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    
    const isTouch = 'touches' in e;
    const clientX = isTouch ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = isTouch ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;

    const x = clientX - containerRect.left - this.dragOffset.x + container.scrollLeft;
    const y = clientY - containerRect.top - this.dragOffset.y + container.scrollTop;

    this.dispatchEvent(new CustomEvent('element-moved', {
      detail: { id: this.draggingId, x, y },
      bubbles: true,
      composed: true
    }));
  };

  private onMouseUp = () => {
    this.draggingId = null;
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('touchmove', this.onMouseMove as any);
    window.removeEventListener('touchend', this.onMouseUp as any);
  };

  render() {
    return html`
      <div class="blackboard-header">
        <h2>Blackboard</h2>
        <div style="display: flex; gap: 0.75rem;">
          ${this.isDrawingMode ? html`
            <button class="clear-btn" @click=${this.recognizeHandwriting}>
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
              Recognize
            </button>
            <button class="clear-btn" @click=${this.clearCanvas}>
              Clear Drawing
            </button>
          ` : ''}
          <button class="clear-btn ${this.isDrawingMode ? 'active' : ''}" @click=${this.toggleDrawingMode} style="${this.isDrawingMode ? 'background: rgba(255,255,255,0.1);' : ''}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"></path><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"></path><path d="M2 2l7.586 7.586"></path><circle cx="11" cy="11" r="2"></circle></svg>
            ${this.isDrawingMode ? 'Stop Drawing' : 'Draw'}
          </button>
          <label class="clear-btn" style="cursor: pointer; display: flex; align-items: center; gap: 0.5rem;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            Upload Image
            <input type="file" accept="image/*" style="display: none;" @change=${this.handleImageUpload}>
          </label>
          <button class="clear-btn" @click=${this.handleDownload}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Export
          </button>
          <button class="clear-btn" @click=${this.handleClear}>Clear All</button>
        </div>
      </div>
      <div class="blackboard-container">
        <canvas 
          class="drawing-canvas ${this.isDrawingMode ? 'active' : ''}"
          @mousedown=${this.startDrawing}
          @mousemove=${this.draw}
          @mouseup=${this.stopDrawing}
          @mouseout=${this.stopDrawing}
          @touchstart=${this.startDrawing}
          @touchmove=${this.draw}
          @touchend=${this.stopDrawing}
        ></canvas>
        ${this.elements.length === 0 && !this.isDrawingMode ? html`
          <div style="height: 100%; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-family: 'Inter', sans-serif; pointer-events: none; text-align: center; padding: 2rem;">
            <p>Visual aids and notes generated by Swayam will appear here.</p>
          </div>
        ` : ''}
        ${this.elements.map(el => {
          if (el.type === 'image') {
            return html`
              <div 
                class="image-card" 
                style="left: ${el.x}px; top: ${el.y}px;"
                @mousedown=${(e: MouseEvent) => this.onMouseDown(e, el)}
                @touchstart=${(e: TouchEvent) => this.onMouseDown(e, el)}
                @click=${() => this.openModal(el)}>
                <div class="image-wrapper">
                  <img src="${el.url}" alt="${el.prompt}" referrerPolicy="no-referrer" draggable="false">
                </div>
                <div class="prompt-overlay">
                  <p class="prompt-text">${el.prompt}</p>
                </div>
              </div>
            `;
          } else if (el.type === 'mindmap') {
            return html`
              <div 
                class="mindmap-card" 
                style="left: ${el.x}px; top: ${el.y}px;"
                @mousedown=${(e: MouseEvent) => this.onMouseDown(e, el)}
                @touchstart=${(e: TouchEvent) => this.onMouseDown(e, el)}>
                <h3>${el.prompt || 'Mindmap'}</h3>
                <div class="mermaid-container" data-id="${el.id}" data-syntax="${el.text}"></div>
              </div>
            `;
          } else {
            return html`
              <div 
                class="text-card" 
                style="left: ${el.x}px; top: ${el.y}px;"
                @mousedown=${(e: MouseEvent) => this.onMouseDown(e, el)}
                @touchstart=${(e: TouchEvent) => this.onMouseDown(e, el)}>
                <h3>${el.prompt || 'Note'}</h3>
                <div>${el.text}</div>
              </div>
            `;
          }
        })}
      </div>

      ${this.selectedElement ? html`
        <div class="modal-overlay" @click=${this.closeModal}>
          <div class="modal-content">
            <img class="modal-image" src="${this.selectedElement.url}" alt="${this.selectedElement.prompt}" referrerPolicy="no-referrer">
            <p class="modal-prompt">${this.selectedElement.prompt}</p>
          </div>
        </div>
      ` : ''}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'gdm-whiteboard': GdmWhiteboard;
  }
}
