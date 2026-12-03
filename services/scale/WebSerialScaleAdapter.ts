import { ScaleAdapter, ScaleReading, ScaleStatus } from './ScaleAdapter';

/**
 * WebSerialScaleAdapter
 * Comunica com balanças seriais via Web Serial API nativa do navegador (Toledo Prix 3, Filizola Platina, Urano POP).
 */
export class WebSerialScaleAdapter implements ScaleAdapter {
  id = 'web-serial-scale';
  name = 'Balança Serial (Toledo / Filizola / Urano)';
  status: ScaleStatus = 'disconnected';

  private port: any = null;
  private reader: any = null;
  private isReading = false;
  private readingLoopPromise: Promise<void> | null = null;
  private currentReading: ScaleReading = {
    weightKg: 0,
    isStable: false,
    unit: 'kg',
  };
  private listeners: Array<(reading: ScaleReading) => void> = [];
  private statusListeners: Array<(status: ScaleStatus) => void> = [];

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  private setStatus(status: ScaleStatus) {
    this.status = status;
    this.statusListeners.forEach((cb) => {
      try {
        cb(status);
      } catch (err) {
        console.error('Erro no listener de status da balança serial:', err);
      }
    });
  }

  onStatusChange(callback: (status: ScaleStatus) => void): () => void {
    this.statusListeners.push(callback);
    callback(this.status);
    return () => {
      this.statusListeners = this.statusListeners.filter((cb) => cb !== callback);
    };
  }

  async connect(): Promise<boolean> {
    if (!WebSerialScaleAdapter.isSupported()) {
      console.warn('Web Serial API não suportada neste navegador.');
      this.setStatus('error');
      return false;
    }

    if (this.port) {
      await this.disconnect();
    }

    try {
      this.setStatus('connecting');
      const requestedPort = await (navigator as any).serial.requestPort();
      this.port = requestedPort;

      await this.port.open({
        baudRate: 9600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
      });

      this.setStatus('connected');
      this.readingLoopPromise = this.startContinuousReading();
      return true;
    } catch (err) {
      console.error('Falha ao conectar na balança serial:', err);
      this.port = null;
      this.setStatus('error');
      return false;
    }
  }

  async disconnect(): Promise<void> {
    this.isReading = false;

    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {}
    }

    if (this.readingLoopPromise) {
      try {
        await this.readingLoopPromise;
      } catch {}
      this.readingLoopPromise = null;
    }

    this.reader = null;

    if (this.port) {
      try {
        await this.port.close();
      } catch {}
      this.port = null;
    }

    this.setStatus('disconnected');
  }

  async readWeight(): Promise<ScaleReading> {
    return this.currentReading;
  }

  onWeightChange(callback: (reading: ScaleReading) => void): () => void {
    this.listeners.push(callback);
    callback(this.currentReading);

    return () => {
      this.listeners = this.listeners.filter((cb) => cb !== callback);
    };
  }

  private async startContinuousReading() {
    if (!this.port || !this.port.readable || this.isReading) return;

    this.isReading = true;
    let buffer = '';
    const decoder = new TextDecoder();

    try {
      while (this.port && this.port.readable && this.isReading) {
        this.reader = this.port.readable.getReader();
        try {
          while (this.isReading) {
            const { value, done } = await this.reader.read();
            if (done) break;
            if (value) {
              const chunkText = decoder.decode(value, { stream: true });
              buffer += chunkText;
              if (buffer.length > 1024) {
                buffer = buffer.slice(-256);
              }

              const frames = buffer.split(/[\r\n\x03]+/);
              if (frames.length > 1) {
                const completeFrame = frames[frames.length - 2].replace(/[\x02\x05]/g, '').trim();
                buffer = frames[frames.length - 1];
                if (completeFrame) {
                  this.parseFrame(completeFrame);
                }
              }
            }
          }
        } finally {
          try {
            this.reader.releaseLock();
          } catch {}
          this.reader = null;
        }
      }
    } catch (err) {
      if (this.isReading) {
        console.error('Erro de leitura contínua da balança:', err);
        this.setStatus('error');
      }
    } finally {
      this.isReading = false;
    }
  }

  /**
   * Faz o parser do frame de peso da balança.
   * Rejeita leituras negativas e sinaliza instabilidade quando aplicável.
   */
  private parseFrame(frame: string) {
    if (/-/.test(frame)) {
      return;
    }

    const isUnstable = /\b(US|U|I)\b/i.test(frame) || frame.includes('?');
    const match = frame.match(/\d+(?:[.,]\d+)?/);
    if (!match) return;

    const rawToken = match[0].replace(',', '.');
    let weightKg = 0;

    if (rawToken.includes('.')) {
      weightKg = parseFloat(rawToken);
    } else if (rawToken.length >= 4) {
      weightKg = parseInt(rawToken, 10) / 1000;
    } else {
      return;
    }

    if (Number.isFinite(weightKg) && weightKg >= 0 && weightKg <= 35) {
      this.currentReading = {
        weightKg: Number(weightKg.toFixed(3)),
        isStable: !isUnstable,
        unit: 'kg',
        raw: frame,
      };

      this.notifyListeners(this.currentReading);
    }
  }

  private notifyListeners(reading: ScaleReading) {
    this.listeners.forEach((cb) => {
      try {
        cb(reading);
      } catch (err) {
        console.error('Erro no listener da balança serial:', err);
      }
    });
  }
}
