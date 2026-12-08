import { Excalidraw, exportToBlob, serializeAsJSON } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';

/** A saved scene: what serializeAsJSON produces, or what the server stored for an earlier round. */
export interface SceneData { elements?: unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> }

export function toSceneData(value: unknown): SceneData | null {
  if (typeof value === 'string') {
    try {
      return toSceneData(JSON.parse(value));
    } catch {
      return null;
    }
  }
  if (value && typeof value === 'object' && Array.isArray((value as SceneData).elements)) return value as SceneData;
  return null;
}

export const sceneJson = (api: ExcalidrawImperativeAPI): string =>
  serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), 'local');

/** PNG of the whole drawing on a white background, base64 without the data: prefix. */
export async function exportPngBase64(api: ExcalidrawImperativeAPI): Promise<string> {
  const blob = await exportToBlob({
    elements: api.getSceneElements(),
    appState: { ...api.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' },
    files: api.getFiles(),
    mimeType: 'image/png',
    exportPadding: 16,
    maxWidthOrHeight: 2400,
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function Whiteboard({ initialScene, onReady, onChange }: { initialScene: SceneData | null; onReady: (api: ExcalidrawImperativeAPI) => void; onChange: () => void }) {
  const initialData = initialScene ? ({ ...initialScene, scrollToContent: true } as ExcalidrawInitialDataState) : null;
  return (
    <div className="whiteboard-canvas">
      <Excalidraw initialData={initialData} excalidrawAPI={onReady} onChange={onChange} UIOptions={{ canvasActions: { loadScene: false } }} />
    </div>
  );
}
