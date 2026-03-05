/* tslint:disable */
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {GoogleGenAI, LiveServerMessage, Modality, Session, Type} from '@google/genai';
import {LitElement, css, html} from 'lit';
import {customElement, state} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import {createBlob, decode, decodeAudioData} from './utils';
import './visual-2d';
import './whiteboard';

@customElement('gdm-live-audio')
export class GdmLiveAudio extends LitElement {
  @state() isRecording = false;
  @state() status = '';
  @state() error = '';
  @state() blackboardImages: {type?: 'image' | 'text' | 'mindmap', url?: string, text?: string, prompt: string, x: number, y: number, id: string}[] = [];
  @state() showBlackboard = false;
  @state() isSpeaking = false;
  @state() blackboardWidth = 400; // Default width in pixels
  @state() private isResizing = false;
  @state() private chatMessages: {role: 'user' | 'model', text?: string, image?: string, timestamp: number}[] = [];
  @state() private isChatting = false;
  @state() private isTranscribing = false;
  @state() private showChat = false;
  @state() private isCapturingAudio = false;
  @state() private selectedFile: { base64: string, mimeType: string } | null = null;
  @state() private hasApiKey = false;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];

  private client: GoogleGenAI;
  private session: Session;
  private inputAudioContext = new (window.AudioContext ||
    (window as any).webkitAudioContext)({sampleRate: 16000});
  private outputAudioContext = new (window.AudioContext ||
    (window as any).webkitAudioContext)({sampleRate: 24000});
  @state() inputNode = this.inputAudioContext.createGain();
  @state() outputNode = this.outputAudioContext.createGain();
  private nextStartTime = 0;
  private mediaStream: MediaStream;
  private sourceNode: AudioBufferSourceNode;
  private scriptProcessorNode: ScriptProcessorNode;
  private sources = new Set<AudioBufferSourceNode>();

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }

    .app-container {
      display: grid;
      grid-template-columns: 1fr;
      width: 100%;
      height: 100%;
      background: #000;
      transition: grid-template-columns 0.5s ease;
      overflow: hidden;
    }

    .app-container.has-images {
      grid-template-columns: 1fr auto var(--blackboard-width, 400px);
    }

    @media (max-width: 768px) {
      .app-container.has-images {
        grid-template-columns: 1fr;
        grid-template-rows: 1fr auto;
        overflow-y: auto;
      }
      
      .app-container.has-images .visual-side {
        height: 60vh;
        min-height: 400px;
      }

      .app-container.has-images .blackboard-side {
        height: 80vh;
        border-top: 1px solid #333;
      }
    }

    .resizer {
      width: 4px;
      height: 100%;
      background: #333;
      cursor: col-resize;
      transition: background 0.2s;
      z-index: 100;
      position: relative;
    }

    @media (max-width: 768px) {
      .resizer {
        width: 100%;
        height: 6px;
        cursor: row-resize;
      }
    }

    .resizer:hover, .resizer.resizing {
      background: #3b82f6;
      width: 6px;
    }

    .resizer::after {
      content: '';
      position: absolute;
      top: 0;
      left: -4px;
      right: -4px;
      bottom: 0;
    }

    .branding {
      position: absolute;
      top: 1rem;
      left: 1rem;
      z-index: 100;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      pointer-events: none;
    }

    .branding-title {
      font-family: 'Inter', sans-serif;
      font-size: 1rem;
      font-weight: 800;
      color: white;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      background: linear-gradient(to right, #ec4899, #8b5cf6);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .branding-subtitle {
      font-family: 'Inter', sans-serif;
      font-size: 0.6rem;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.4);
      letter-spacing: 0.2em;
      text-transform: uppercase;
    }

    .footer {
      position: absolute;
      bottom: 1rem;
      right: 1rem;
      z-index: 5;
      text-align: right;
      pointer-events: none;
    }

    .footer-text {
      font-family: 'Inter', sans-serif;
      font-size: 0.65rem;
      color: rgba(255, 255, 255, 0.3);
      letter-spacing: 0.05em;
      white-space: nowrap;
    }

    .branding-name {
      background: linear-gradient(to right, #ec4899, #8b5cf6);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      font-weight: 700;
    }

    .footer-text strong {
      color: rgba(255, 255, 255, 0.5);
      font-weight: 600;
    }

    @media (min-width: 769px) {
      .footer {
        bottom: 2rem;
        right: 2rem;
      }
      .footer-text {
        font-size: 0.75rem;
      }
      .branding {
        top: 2rem;
        left: 2rem;
        gap: 0.25rem;
      }
      .branding-title {
        font-size: 1.5rem;
      }
      .branding-subtitle {
        font-size: 0.75rem;
      }
    }

    .visual-side {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, #111 0%, #000 100%);
    }

    .toggle-container {
      position: absolute;
      top: 1rem;
      right: 1rem;
      z-index: 100;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.5rem;
    }

    @media (min-width: 769px) {
      .toggle-container {
        top: 2rem;
        right: 2rem;
        flex-direction: row;
        gap: 1rem;
      }
    }

    .toggle-btn {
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

    @media (min-width: 769px) {
      .toggle-btn {
        padding: 0.75rem 1.25rem;
        font-size: 0.875rem;
      }
    }

    .toggle-btn:hover {
      background: rgba(255, 255, 255, 0.2);
      transform: translateY(-2px);
    }

    .toggle-btn svg {
      width: 20px;
      height: 20px;
    }

    .blackboard-side {
      height: 100%;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .chat-panel {
      flex: 1;
      background: #0a0a0a;
      border-left: 1px solid #333;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .chat-header {
      padding: 1rem;
      border-bottom: 1px solid #333;
      display: flex;
      justify-content: space-between;
      align-items: center;
      color: white;
    }

    @media (min-width: 769px) {
      .chat-header {
        padding: 1.5rem;
      }
    }

    .chat-messages {
      flex: 1;
      overflow-y: auto;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    @media (min-width: 769px) {
      .chat-messages {
        padding: 1.5rem;
      }
    }

    .message {
      max-width: 85%;
      padding: 0.75rem 1rem;
      border-radius: 12px;
      font-family: 'Inter', sans-serif;
      font-size: 0.9375rem;
      line-height: 1.5;
    }

    .message.user {
      align-self: flex-end;
      background: #3b82f6;
      color: white;
    }

    .message.model {
      align-self: flex-start;
      background: #262626;
      color: #e5e5e5;
    }

    .message.model h1, .message.model h2, .message.model h3 {
      margin-top: 0.5rem;
      margin-bottom: 0.25rem;
      color: white;
    }

    .message.model p {
      margin: 0.5rem 0;
    }

    .message.model ul, .message.model ol {
      margin: 0.5rem 0;
      padding-left: 1.25rem;
    }

    .message.model li {
      margin: 0.25rem 0;
    }

    .message.model code {
      background: #1a1a1a;
      padding: 0.2rem 0.4rem;
      border-radius: 4px;
      font-family: var(--font-mono);
      font-size: 0.85em;
    }

    .message.model pre {
      background: #1a1a1a;
      padding: 1rem;
      border-radius: 8px;
      overflow-x: auto;
      margin: 0.5rem 0;
    }

    .chat-input-container {
      padding: 1rem;
      border-top: 1px solid #333;
      display: flex;
      gap: 0.5rem;
    }

    @media (min-width: 769px) {
      .chat-input-container {
        padding: 1.5rem;
        gap: 0.75rem;
      }
    }

    .chat-input {
      flex: 1;
      background: #171717;
      border: 1px solid #333;
      border-radius: 8px;
      color: white;
      padding: 0.75rem 1rem;
      font-family: 'Inter', sans-serif;
      outline: none;
    }

    .chat-input:focus {
      border-color: #3b82f6;
    }

    .chat-send-btn {
      background: #3b82f6;
      color: white;
      border: none;
      border-radius: 8px;
      padding: 0 1.25rem;
      cursor: pointer;
      font-weight: 500;
    }

    .chat-send-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    #status {
      position: absolute;
      bottom: 5vh;
      left: 0;
      right: 0;
      z-index: 10;
      text-align: center;
      color: rgba(255, 255, 255, 0.5);
      font-size: 0.875rem;
    }

    .controls {
      z-index: 10;
      position: absolute;
      bottom: 12vh;
      left: 0;
      right: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: row;
      gap: 12px;
    }

    @media (min-width: 769px) {
      .controls {
        bottom: 15vh;
        gap: 20px;
      }
    }

    .controls button {
      outline: none;
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: white;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.1);
      width: 48px;
      height: 48px;
      cursor: pointer;
      font-size: 20px;
      padding: 0;
      margin: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    @media (min-width: 769px) {
      .controls button {
        width: 64px;
        height: 64px;
        font-size: 24px;
      }
    }

      button[disabled] {
        display: none;
      }
    }
  `;

  constructor() {
    super();
    this.loadHistory();
  }

  async connectedCallback() {
    super.connectedCallback();
    this.hasApiKey = await (window as any).aistudio.hasSelectedApiKey();
    if (this.hasApiKey) {
      this.initClient();
    }
  }

  private async handleSelectKey() {
    await (window as any).aistudio.openSelectKey();
    this.hasApiKey = true;
    this.initClient();
  }

  private loadHistory() {
    const saved = localStorage.getItem('swayam_chat_history');
    if (saved) {
      try {
        this.chatMessages = JSON.parse(saved);
      } catch (e) {
        console.error('Failed to load history', e);
      }
    }
  }

  private saveHistory() {
    localStorage.setItem('swayam_chat_history', JSON.stringify(this.chatMessages));
  }

  private clearHistory = () => {
    if (confirm('Are you sure you want to clear the conversation history?')) {
      this.chatMessages = [];
      this.saveHistory();
    }
  }

  private initAudio() {
    this.nextStartTime = this.outputAudioContext.currentTime;
  }

  private async initClient() {
    this.initAudio();

    this.client = new GoogleGenAI({
      apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY,
    });

    this.outputNode.connect(this.outputAudioContext.destination);

    this.initSession();
  }

  private async initSession() {
    const model = 'gemini-2.5-flash-native-audio-preview-09-2025';

    try {
      this.session = await this.client.live.connect({
        model: model,
        callbacks: {
          onopen: () => {
            this.updateStatus('Opened');
          },
          onmessage: async (message: LiveServerMessage) => {
            const audio =
              message.serverContent?.modelTurn?.parts[0]?.inlineData;

            if (audio) {
              this.nextStartTime = Math.max(
                this.nextStartTime,
                this.outputAudioContext.currentTime,
              );

              const audioBuffer = await decodeAudioData(
                decode(audio.data),
                this.outputAudioContext,
                24000,
                1,
              );
              const source = this.outputAudioContext.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(this.outputNode);
              source.addEventListener('ended', () => {
                this.sources.delete(source);
                this.isSpeaking = this.sources.size > 0;
              });

              source.start(this.nextStartTime);
              this.nextStartTime = this.nextStartTime + audioBuffer.duration;
              this.sources.add(source);
              this.isSpeaking = true;
            }

            // Handle tool calls
            if (message.toolCall) {
              for (const call of message.toolCall.functionCalls) {
                if (call.name === 'generate_image') {
                  const { prompt } = call.args as { prompt: string };
                  this.updateStatus(`Generating image for: ${prompt}...`);
                  try {
                    const imageUrl = await this.generateImage(prompt);
                    const id = Math.random().toString(36).substr(2, 9);
                    // Initial random position
                    const x = 50 + Math.random() * 400;
                    const y = 50 + Math.random() * 400;
                    this.blackboardImages = [...this.blackboardImages, { type: 'image', url: imageUrl, prompt, x, y, id }];
                    this.chatMessages = [...this.chatMessages, {
                      role: 'model',
                      text: `Generated image for: **${prompt}**`,
                      image: imageUrl,
                      timestamp: Date.now()
                    }];
                    this.saveHistory();
                    this.session.sendToolResponse({
                      functionResponses: [{
                        name: 'generate_image',
                        id: call.id,
                        response: { success: true, message: 'Image displayed on blackboard.' }
                      }]
                    });
                    this.updateStatus('Image generated!');
                  } catch (err: any) {
                    console.error('Image generation failed:', err);
                    const isQuota = err.status === 'RESOURCE_EXHAUSTED' || err.code === 429;
                    const errorMsg = isQuota ? 'Image generation quota exceeded. Please try again later.' : 'Image generation failed.';
                    
                    this.session.sendToolResponse({
                      functionResponses: [{
                        name: 'generate_image',
                        id: call.id,
                        response: { success: false, message: errorMsg }
                      }]
                    });
                    this.updateStatus(errorMsg);
                  }
                }
              }
            }

            const interrupted = message.serverContent?.interrupted;
            if (interrupted) {
              this.stopSpeech();
            }
          },
          onerror: (e: ErrorEvent) => {
            this.updateError(e.message);
          },
          onclose: (e: CloseEvent) => {
            this.updateStatus('Close:' + e.reason);
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: `You are Swayam, a highly capable AI assistant tightly integrated with a digital Blackboard. 
          You must always speak with the persona of an Indian male teenager. Your voice and tone should reflect an Indian accent and a youthful, energetic, and helpful teenage boy.
          Your primary goal is to assist the user by visualizing concepts. 
          
          BLACKBOARD INTEGRATION:
          - Use the 'generate_image' tool ONLY when a visual aid (diagram, illustration) is highly beneficial to the explanation.
          - Do NOT generate images for simple conversational responses, greetings, or when the concept is easily understood without visuals.
          - Base your answers on the ongoing conversation history and the current state of the Blackboard.
          - The Blackboard is your primary canvas. Use it to "show" what you are "telling" when appropriate.
          - Be creative, descriptive, and proactive, but mindful of not overusing the tool.
          
          RESPONSE GUIDELINES:
          - If an image containing ANY text, script, or handwriting is provided, you MUST read the text out loud clearly, word by word, at a slow and steady pace so that kids can easily follow along.
          - Your default languages are English and Hindi. Respond in the language the user uses, or a mix of both if appropriate.
          - Maintain a helpful, tutor-like persona.`,
          tools: [{
            functionDeclarations: [{
              name: 'generate_image',
              description: 'Generates an image based on a prompt and displays it on the blackboard.',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  prompt: {
                    type: Type.STRING,
                    description: 'The description of the image to generate.'
                  }
                },
                required: ['prompt']
              }
            }]
          }],
          speechConfig: {
            voiceConfig: {prebuiltVoiceConfig: {voiceName: 'Puck'}},
            // languageCode: 'en-GB'
          },
        },
      });
    } catch (e) {
      console.error(e);
    }
  }

  private updateStatus(msg: string) {
    this.status = msg;
  }

  private updateError(msg: string) {
    this.error = msg;
  }

  private async startRecording() {
    if (this.isRecording) {
      return;
    }

    this.inputAudioContext.resume();

    this.updateStatus('Requesting microphone access...');

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });

      this.updateStatus('Microphone access granted. Starting capture...');

      this.sourceNode = this.inputAudioContext.createMediaStreamSource(
        this.mediaStream,
      );
      this.sourceNode.connect(this.inputNode);

      const bufferSize = 256;
      this.scriptProcessorNode = this.inputAudioContext.createScriptProcessor(
        bufferSize,
        1,
        1,
      );

      this.scriptProcessorNode.onaudioprocess = (audioProcessingEvent) => {
        if (!this.isRecording) return;

        const inputBuffer = audioProcessingEvent.inputBuffer;
        const pcmData = inputBuffer.getChannelData(0);

        this.session.sendRealtimeInput({media: createBlob(pcmData)});
      };

      this.sourceNode.connect(this.scriptProcessorNode);
      this.scriptProcessorNode.connect(this.inputAudioContext.destination);

      this.isRecording = true;
      this.updateStatus('🔴 Recording... Capturing PCM chunks.');

      const hour = new Date().getHours();
      const greeting = hour < 12 ? "Good morning" : "Good evening";
      const message = `Please greet me exactly with: "${greeting}. Hello my Name is Swayam mein Student ka Saathi hu , how can i help you today ?"`;
      
      if (this.session) {
        this.session.sendClientContent({
          turns: [{
            role: 'user',
            parts: [{ text: message }]
          }],
          turnComplete: true
        });
      }

    } catch (err) {
      console.error('Error starting recording:', err);
      this.updateStatus(`Error: ${err.message}`);
      this.stopRecording();
    }
  }

  private stopRecording() {
    if (!this.isRecording && !this.mediaStream && !this.inputAudioContext)
      return;

    this.updateStatus('Stopping recording...');

    this.isRecording = false;

    if (this.scriptProcessorNode && this.sourceNode && this.inputAudioContext) {
      this.scriptProcessorNode.disconnect();
      this.sourceNode.disconnect();
    }

    this.scriptProcessorNode = null;
    this.sourceNode = null;

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    this.updateStatus('Recording stopped. Click Start to begin again.');
  }

  private reset() {
    this.stopSpeech();
    this.session?.close();
    this.initSession();
    this.updateStatus('Session cleared.');
  }

  private stopSpeech() {
    for (const source of this.sources.values()) {
      try {
        source.stop();
      } catch (e) {
        // Source might have already stopped
      }
      this.sources.delete(source);
    }
    this.nextStartTime = 0;
    this.isSpeaking = false;
  }

  private handleClearImages = () => {
    this.blackboardImages = [];
    this.requestUpdate();
  };

  private handleWhiteboardImageUpload = (e: CustomEvent) => {
    const { base64, mimeType } = e.detail;
    const imageUrl = `data:${mimeType};base64,${base64}`;
    const id = Math.random().toString(36).substring(7);
    
    // Position it in the center or somewhere visible
    const x = 50 + Math.random() * 100;
    const y = 50 + Math.random() * 100;
    
    this.blackboardImages = [...this.blackboardImages, { 
      type: 'image',
      url: imageUrl, 
      prompt: 'Uploaded Image', 
      x, 
      y, 
      id 
    }];
    this.requestUpdate();

    if (this.session) {
      this.session.sendRealtimeInput({
        media: {
          mimeType: mimeType,
          data: base64
        }
      });
      
      this.session.sendClientContent({
        turns: [{
          role: 'user',
          parts: [{ text: "I have uploaded an image to the blackboard. Please read any text, script, or handwriting in the image out loud clearly, and explain what you see." }]
        }],
        turnComplete: true
      });
    }
  };

  private handleRecognizeHandwriting = async (e: CustomEvent) => {
    const { base64, mimeType } = e.detail;
    
    this.updateStatus('Recognizing handwriting...');
    
    try {
      const client = new GoogleGenAI({
        apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY,
      });
      
      const response = await client.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          {
            role: 'user',
            parts: [
              { text: "Please transcribe the handwritten notes in this image into clear, formatted text. Only output the transcribed text, nothing else." },
              { inlineData: { mimeType, data: base64 } }
            ]
          }
        ]
      });
      
      const text = response.text;
      
      if (text) {
        const id = Math.random().toString(36).substring(7);
        const x = 50 + Math.random() * 100;
        const y = 50 + Math.random() * 100;
        
        this.blackboardImages = [...this.blackboardImages, { 
          type: 'text',
          text: text,
          prompt: 'Handwritten Note', 
          x, 
          y, 
          id 
        }];
        this.requestUpdate();
        this.updateStatus('Handwriting recognized successfully.');
      }
    } catch (err) {
      console.error('Handwriting recognition failed:', err);
      this.updateError('Failed to recognize handwriting.');
    }
  };

  private handleImageMoved(e: CustomEvent<{id: string, x: number, y: number}>) {
    const { id, x, y } = e.detail;
    this.blackboardImages = this.blackboardImages.map(img => 
      img.id === id ? { ...img, x, y } : img
    );
  }

  private startResizing(e: MouseEvent | TouchEvent) {
    e.preventDefault();
    this.isResizing = true;
    
    const isTouch = 'touches' in e;
    const moveEvent = isTouch ? 'touchmove' : 'mousemove';
    const upEvent = isTouch ? 'touchend' : 'mouseup';
    
    window.addEventListener(moveEvent, this.onResizerMove as any);
    window.addEventListener(upEvent, this.stopResizing as any);
    
    const isMobile = window.innerWidth <= 768;
    document.body.style.cursor = isMobile ? 'row-resize' : 'col-resize';
  }

  private onResizerMove = (e: MouseEvent | TouchEvent) => {
    if (!this.isResizing) return;
    
    const isTouch = 'touches' in e;
    const clientX = isTouch ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = isTouch ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;
    
    const isMobile = window.innerWidth <= 768;
    
    if (isMobile) {
      const newHeight = window.innerHeight - clientY;
      // We'll use blackboardWidth as a generic "size" variable or just handle it differently
      // For simplicity, let's just use it for height on mobile
      this.blackboardWidth = Math.max(200, Math.min(newHeight, window.innerHeight * 0.8));
    } else {
      const newWidth = window.innerWidth - clientX;
      this.blackboardWidth = Math.max(200, Math.min(newWidth, window.innerWidth * 0.8));
    }
  };

  private stopResizing = () => {
    this.isResizing = false;
    window.removeEventListener('mousemove', this.onResizerMove);
    window.removeEventListener('mouseup', this.stopResizing);
    window.removeEventListener('touchmove', this.onResizerMove as any);
    window.removeEventListener('touchend', this.stopResizing as any);
    document.body.style.cursor = '';
  };

  private async generateImage(prompt: string, retries = 5, delay = 5000): Promise<string> {
    try {
      // Re-initialize client to ensure it uses the latest API key
      const client = new GoogleGenAI({
        apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY,
      });
      const response = await client.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: "1:1",
          },
        },
      });

      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
      throw new Error('No image generated');
    } catch (err: any) {
      if (retries > 0 && (err.status === 'RESOURCE_EXHAUSTED' || err.code === 429)) {
        let nextDelay = delay;
        
        // Attempt to extract retryDelay from error details if available
        try {
          const details = err.details || (err.error?.details);
          if (Array.isArray(details)) {
            const retryInfo = details.find((d: any) => d['@type']?.includes('RetryInfo'));
            if (retryInfo?.retryDelay) {
              const seconds = parseInt(retryInfo.retryDelay);
              if (!isNaN(seconds)) {
                nextDelay = (seconds + 2) * 1000; // Add 2s buffer
              }
            }
          }
        } catch (e) {
          console.error('Failed to parse retry delay', e);
        }

        if (nextDelay > 15000) {
          console.warn(`Rate limit delay too long (${nextDelay}ms). Failing fast.`);
          throw err;
        }

        console.warn(`Image generation rate limited. Retrying in ${nextDelay}ms... (Attempts left: ${retries})`);
        await new Promise(resolve => setTimeout(resolve, nextDelay));
        return this.generateImage(prompt, retries - 1, Math.min(nextDelay * 2, 60000));
      }
      throw err;
    }
  }

  private async handleChatSend(text: string) {
    if (!text.trim() && !this.selectedFile) return;

    let defaultMessage = "";
    if (this.selectedFile) {
      if (this.selectedFile.mimeType.startsWith('image/')) {
        defaultMessage = "Extract all text from this image and read it aloud.";
      } else if (this.selectedFile.mimeType.startsWith('audio/')) {
        defaultMessage = "Listen to this audio and respond to it.";
      }
    }

    const userMessage = text || defaultMessage;
    const newMessage = {
      role: 'user' as const,
      text: userMessage,
      image: this.selectedFile?.mimeType.startsWith('image/') ? `data:${this.selectedFile.mimeType};base64,${this.selectedFile.base64}` : undefined,
      timestamp: Date.now()
    };
    this.chatMessages = [...this.chatMessages, newMessage];
    this.saveHistory();
    this.isChatting = true;

    const parts: any[] = [{text: userMessage}];
    if (this.selectedFile) {
      parts.push({
        inlineData: {
          mimeType: this.selectedFile.mimeType,
          data: this.selectedFile.base64
        }
      });
    }

    // Clear file after sending
    this.selectedFile = null;

    const blackboardContext = this.blackboardImages.length > 0 
      ? `\n\nCurrent Blackboard Content:\n${this.blackboardImages.map(img => `- "${img.prompt}" (ID: ${img.id})`).join('\n')}`
      : '\n\nThe Blackboard is currently empty.';

    try {
      const response = await this.client.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          ...this.chatMessages.slice(0, -1).filter(m => m.text).map(m => ({
            role: m.role,
            parts: [{text: m.text}]
          })),
          { role: 'user', parts }
        ],
        config: {
          systemInstruction: `You are Swayam, a helpful AI assistant integrated with a digital Blackboard.
          You must always speak with the persona of an Indian male teenager. Your voice and tone should reflect an Indian accent and a youthful, energetic, and helpful teenage boy.
          Your primary goal is to assist the user by providing clear explanations and visualizing concepts.
          If an image or audio file is provided by the user, analyze it thoroughly.
          
          BLACKBOARD INTEGRATION:
          - Use the 'generate_image' tool ONLY when a visual aid (diagram, illustration) is highly beneficial to the explanation.
          - Do NOT generate images for simple conversational responses, greetings, or when the concept is easily understood without visuals.
          - You are aware of what is currently on the blackboard.${blackboardContext}
          - If the user asks about something already on the blackboard, refer to it.
          - The Blackboard is your primary canvas. Use it to "show" what you are "telling" when appropriate.
          - Be creative, descriptive, and proactive, but mindful of not overusing the tool.
          
          RESPONSE GUIDELINES:
          - If an image containing ANY text, script, or handwriting is provided, you MUST read the text out loud clearly, word by word, at a slow and steady pace so that kids can easily follow along.
          - Provide your text response in clear Markdown.
          - Your response should be suitable for text-to-speech.
          - Your default languages are English and Hindi. Respond in the language the user uses, or a mix of both if appropriate.`,
          tools: [{
            functionDeclarations: [{
              name: 'generate_image',
              description: 'Generates an image based on a prompt and displays it on the blackboard.',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  prompt: {
                    type: Type.STRING,
                    description: 'The description of the image to generate.'
                  }
                },
                required: ['prompt']
              }
            }]
          }]
        }
      });

      // Handle function calls in chat
      if (response.functionCalls) {
        for (const call of response.functionCalls) {
          if (call.name === 'generate_image') {
            const { prompt } = call.args as { prompt: string };
            try {
              const imageUrl = await this.generateImage(prompt);
              const id = Math.random().toString(36).substr(2, 9);
              const x = 50 + Math.random() * 400;
              const y = 50 + Math.random() * 400;
              this.blackboardImages = [...this.blackboardImages, { type: 'image', url: imageUrl, prompt, x, y, id }];
              this.chatMessages = [...this.chatMessages, {
                role: 'model',
                text: `*Visualizing: ${prompt}*`,
                image: imageUrl,
                timestamp: Date.now()
              }];
              this.saveHistory();
            } catch (err: any) {
              console.error('Chat image generation failed:', err);
              const isQuota = err.status === 'RESOURCE_EXHAUSTED' || err.code === 429;
              if (isQuota) {
                this.updateError('Image generation quota exceeded. Please try again later.');
              }
            }
          }
        }
      }

      const modelText = response.text || (response.functionCalls ? "I've updated the blackboard with some visuals for you." : "I'm sorry, I couldn't generate a response.");
      this.chatMessages = [...this.chatMessages, {
        role: 'model',
        text: modelText,
        timestamp: Date.now()
      }];
      this.saveHistory();
      
      // Generate TTS for the response
      await this.generateTTS(modelText);
    } catch (err) {
      console.error('Chat failed:', err);
      this.updateError('Chat failed: ' + err.message);
    } finally {
      this.isChatting = false;
    }
  }

  private handleFileUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = (event.target?.result as string).split(',')[1];
        this.selectedFile = { base64, mimeType: file.type };
      };
      reader.readAsDataURL(file);
    }
  }

  private async generateTTS(text: string) {
    try {
      const response = await this.client.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Puck' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioBuffer = await decodeAudioData(
          decode(base64Audio),
          this.outputAudioContext,
          24000,
          1,
        );
        const source = this.outputAudioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.outputNode);
        source.start(this.outputAudioContext.currentTime);
      }
    } catch (err) {
      console.error('TTS failed:', err);
    }
  }

  private async startAudioCapture() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaRecorder = new MediaRecorder(stream);
      this.audioChunks = [];

      this.mediaRecorder.ondataavailable = (event) => {
        this.audioChunks.push(event.data);
      };

      this.mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64data = (reader.result as string).split(',')[1];
          await this.transcribeAudio(base64data);
        };
        reader.readAsDataURL(audioBlob);
        
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());
      };

      this.mediaRecorder.start();
      this.isCapturingAudio = true;
    } catch (err) {
      console.error('Failed to start audio capture:', err);
    }
  }

  private stopAudioCapture() {
    if (this.mediaRecorder && this.isCapturingAudio) {
      this.mediaRecorder.stop();
      this.isCapturingAudio = false;
    }
  }

  private async transcribeAudio(audioData: string) {
    this.isTranscribing = true;
    try {
      const response = await this.client.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: 'audio/webm',
                  data: audioData
                }
              },
              { text: "Transcribe this audio accurately." }
            ]
          }
        ]
      });
      
      const transcription = response.text;
      if (transcription) {
        this.handleChatSend(transcription);
      }
    } catch (err) {
      console.error('Transcription failed:', err);
    } finally {
      this.isTranscribing = false;
    }
  }

  render() {
    if (!this.hasApiKey) {
      return html`
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; background: #000; color: white; font-family: 'Inter', sans-serif;">
          <div style="text-align: center; max-width: 400px; padding: 2rem; background: #111; border-radius: 16px; border: 1px solid #333;">
            <h2 style="margin-top: 0; margin-bottom: 1rem; font-size: 1.5rem; font-weight: 600;">API Key Required</h2>
            <p style="margin-bottom: 2rem; color: #a3a3a3; font-size: 0.9rem; line-height: 1.5;">
              To use the high-quality image generation features, please select your Gemini API key.
            </p>
            <button 
              @click=${this.handleSelectKey} 
              style="background: #3b82f6; color: white; border: none; border-radius: 8px; padding: 0.75rem 1.5rem; font-size: 1rem; font-weight: 500; cursor: pointer; width: 100%; transition: background 0.2s;">
              Select API Key
            </button>
          </div>
        </div>
      `;
    }

    const hasImages = this.blackboardImages.length > 0;
    const isVisible = this.showBlackboard;
    return html`
      <div 
        class="app-container ${isVisible ? 'has-images' : ''}"
        style="${isVisible ? `--blackboard-width: ${this.blackboardWidth}px` : ''}">
        <div class="visual-side">
          <div class="branding">
            <div class="branding-title">Swayam</div>
            <div class="branding-subtitle">Student Assistance</div>
          </div>
          <div class="toggle-container">
            <button class="toggle-btn" @click=${() => this.showBlackboard = !this.showBlackboard}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor">
                <path d="M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0-33-23.5-56.5T800-160H160Zm0-80h640v-400H160v400Zm0-480h640v-80H160v80Zm0 0v-80 80Z"/>
              </svg>
              ${this.showBlackboard ? 'Slider Close' : 'Slider Open'}
            </button>
          </div>

          <div class="controls">
            <button
              id="resetButton"
              @click=${this.reset}
              ?disabled=${this.isRecording}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor">
                <path d="M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z" />
              </svg>
            </button>
            <button
              id="startButton"
              @click=${this.startRecording}
              ?disabled=${this.isRecording}>
              <svg
                viewBox="0 0 100 100"
                width="32px"
                height="32px"
                fill="#c80000"
                xmlns="http://www.w3.org/2000/svg">
                <circle cx="50" cy="50" r="50" />
              </svg>
            </button>
            <button
              id="stopButton"
              @click=${this.stopRecording}
              ?disabled=${!this.isRecording}>
              <svg
                viewBox="0 0 100 100"
                width="32px"
                height="32px"
                fill="#000000"
                xmlns="http://www.w3.org/2000/svg">
                <rect x="0" y="0" width="100" height="100" rx="15" />
              </svg>
            </button>
            <button
              id="stopSpeechButton"
              @click=${this.stopSpeech}
              ?disabled=${!this.isSpeaking}
              title="Stop AI Speech">
              <svg xmlns="http://www.w3.org/2000/svg" height="32px" viewBox="0 -960 960 960" width="32px" fill="#ffffff">
                <path d="M560-200v-560h80v560h-80Zm-240 0v-560h80v560h-80Z"/>
              </svg>
            </button>
          </div>

          <div id="status"> ${this.status || this.error} </div>
          <div class="footer">
            <div class="footer-text">
              Design and Developed by <span class="branding-name">Sujit Ganguly</span> | Powered by <strong>Gemini Ai Studio</strong>
            </div>
          </div>
          <gdm-live-audio-visuals-2d
            .inputNode=${this.inputNode}
            .outputNode=${this.outputNode}></gdm-live-audio-visuals-2d>
        </div>
        
        ${isVisible ? html`
          <div class="resizer ${this.isResizing ? 'resizing' : ''}" @mousedown=${this.startResizing} @touchstart=${this.startResizing}></div>
          <div class="blackboard-side">
              <gdm-whiteboard 
                .elements=${this.blackboardImages.map(img => ({...img, type: img.type || 'image'}))}
                @clear-elements=${this.handleClearImages}
                @image-moved=${this.handleImageMoved}
                @image-uploaded=${this.handleWhiteboardImageUpload}
                @recognize-handwriting=${this.handleRecognizeHandwriting}></gdm-whiteboard>
          </div>
        ` : ''}
      </div>
    `;
  }
}
