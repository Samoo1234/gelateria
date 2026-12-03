import { ScaleAdapter, ScaleReading } from './ScaleAdapter';
import { ManualScaleAdapter } from './ManualScaleAdapter';
import { WebSerialScaleAdapter } from './WebSerialScaleAdapter';

export * from './ScaleAdapter';
export * from './ManualScaleAdapter';
export * from './WebSerialScaleAdapter';

class ScaleManager {
  private manualAdapter: ManualScaleAdapter;
  private serialAdapter: WebSerialScaleAdapter;
  private activeAdapter: ScaleAdapter;
  private weightListeners: Array<(reading: ScaleReading) => void> = [];
  private adapterListeners: Array<(adapter: ScaleAdapter) => void> = [];

  constructor() {
    this.manualAdapter = new ManualScaleAdapter();
    this.serialAdapter = new WebSerialScaleAdapter();
    this.activeAdapter = this.manualAdapter;

    this.manualAdapter.onWeightChange((reading) => {
      if (this.activeAdapter.id === this.manualAdapter.id) {
        this.emitWeight(reading);
      }
    });

    this.serialAdapter.onWeightChange((reading) => {
      if (this.activeAdapter.id === this.serialAdapter.id) {
        this.emitWeight(reading);
      }
    });

    this.serialAdapter.onStatusChange((status) => {
      if (
        (status === 'disconnected' || status === 'error') &&
        this.activeAdapter.id === this.serialAdapter.id
      ) {
        this.activeAdapter = this.manualAdapter;
        this.notifyAdapterListeners();
      }
    });
  }

  getManualAdapter(): ManualScaleAdapter {
    return this.manualAdapter;
  }

  getSerialAdapter(): WebSerialScaleAdapter {
    return this.serialAdapter;
  }

  getActiveAdapter(): ScaleAdapter {
    return this.activeAdapter;
  }

  isSerialActive(): boolean {
    return (
      this.activeAdapter.id === this.serialAdapter.id &&
      this.serialAdapter.status === 'connected'
    );
  }

  useManual(): ManualScaleAdapter {
    if (this.serialAdapter.status === 'connected' || this.serialAdapter.status === 'connecting') {
      void this.serialAdapter.disconnect();
    }
    this.activeAdapter = this.manualAdapter;
    this.notifyAdapterListeners();
    void this.manualAdapter.readWeight().then((reading) => this.emitWeight(reading));
    return this.manualAdapter;
  }

  async useSerial(): Promise<ScaleAdapter> {
    const success = await this.serialAdapter.connect();
    if (success) {
      this.activeAdapter = this.serialAdapter;
      this.notifyAdapterListeners();
      const reading = await this.serialAdapter.readWeight();
      this.emitWeight(reading);
      return this.serialAdapter;
    }
    this.activeAdapter = this.manualAdapter;
    this.notifyAdapterListeners();
    return this.manualAdapter;
  }

  onWeightChange(callback: (reading: ScaleReading) => void): () => void {
    this.weightListeners.push(callback);
    void this.activeAdapter.readWeight().then((reading) => {
      try {
        callback(reading);
      } catch (err) {
        console.error('Erro no callback inicial da balança:', err);
      }
    });

    return () => {
      this.weightListeners = this.weightListeners.filter((cb) => cb !== callback);
    };
  }

  onAdapterChange(callback: (adapter: ScaleAdapter) => void): () => void {
    this.adapterListeners.push(callback);
    callback(this.activeAdapter);
    return () => {
      this.adapterListeners = this.adapterListeners.filter((cb) => cb !== callback);
    };
  }

  private emitWeight(reading: ScaleReading) {
    this.weightListeners.forEach((cb) => {
      try {
        cb(reading);
      } catch (err) {
        console.error('Erro no listener unificado da balança:', err);
      }
    });
  }

  private notifyAdapterListeners() {
    this.adapterListeners.forEach((cb) => {
      try {
        cb(this.activeAdapter);
      } catch (err) {
        console.error('Erro no listener de troca de adaptador da balança:', err);
      }
    });
  }
}

export const scaleManager = new ScaleManager();
