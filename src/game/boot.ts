import originalHtml from "./original.html?raw";
import { IcarusThreeRenderer } from "./three-renderer";

declare global {
  interface Window {
    __gameProbe?: () => Record<string, unknown>;
    __GAME_READY__?: boolean;
    __icarus?: Record<string, any>;
    __icarus3D?: (game: Record<string, any>) => void;
    __startIcarusOriginal?: () => void;
  }
}

type Session = { dispose: () => void };
let session: Session | null = null;

function patchOriginalScript(source: string): string {
  return source
    .replace("window.onload = function () {", "window.__startIcarusOriginal = function () {")
    .replace("window.__icarus = game;", "window.__icarus = game; window.__icarus3D?.(game);")
    .replace("async request(path,data){", "async request(path,data){ if(window.__ICARUS_STATIC_PREVIEW__) throw Error('Global scores require the Cloudflare score service.');")
    .replace("resizeCanvas() {", "resizeCanvas() { if (this.destroyed) return;")
    .replace("const tick = (now) => {", "const tick = (now) => { if (this.destroyed) return;")
    .replaceAll("requestAnimationFrame(tick);", "this.frameHandle = requestAnimationFrame(tick);");
}

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  const root = canvas.parentElement || document.getElementById("game-root");
  if (!root) throw new Error("Falling Icarus mount point is missing");
  window.__GAME_READY__ = false;
  (window as any).__ICARUS_STATIC_PREVIEW__ = import.meta.env.VITE_SCORES_ENABLED !== "true";

  const parsed = new DOMParser().parseFromString(originalHtml, "text/html");
  for (const style of Array.from(parsed.head.querySelectorAll("style"))) {
    const copy = document.createElement("style");
    copy.dataset.icarusOriginal = "true";
    copy.textContent = style.textContent;
    document.head.appendChild(copy);
  }

  const fragment = document.createDocumentFragment();
  for (const node of Array.from(parsed.body.childNodes)) {
    if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === "SCRIPT") continue;
    fragment.appendChild(document.importNode(node, true));
  }
  root.replaceChildren(fragment);

  const inputCanvas = root.querySelector<HTMLCanvasElement>("#game-canvas");
  const stage = root.querySelector<HTMLElement>("#canvas-stage");
  if (!inputCanvas || !stage) throw new Error("Original game canvas was not restored");
  const threeCanvas = document.createElement("canvas");
  threeCanvas.id = "game-canvas-3d";
  threeCanvas.setAttribute("aria-label", "Falling Icarus three-dimensional combat view");
  stage.insertBefore(threeCanvas, inputCanvas);

  let game: Record<string, any> | null = null;
  let renderer: IcarusThreeRenderer | null = null;
  const disposers: Array<() => void> = [];
  const originalWindowAdd = window.addEventListener;
  window.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    originalWindowAdd.call(window, type, listener, options);
    disposers.push(() => window.removeEventListener(type, listener, options));
  } as typeof window.addEventListener;

  const viewport = window.visualViewport;
  const originalViewportAdd = viewport?.addEventListener.bind(viewport);
  if (viewport && originalViewportAdd) {
    viewport.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      originalViewportAdd(type, listener, options);
      disposers.push(() => viewport.removeEventListener(type, listener, options));
    } as typeof viewport.addEventListener;
  }

  window.__icarus3D = current => {
    try {
      renderer = new IcarusThreeRenderer(threeCanvas, current);
      current.render = renderer.render;
      current.threeRenderer = renderer;
      threeCanvas.dataset.renderer = "threejs";
    } catch (error) {
      console.warn("3D renderer unavailable; retaining the original canvas presentation.", error);
      threeCanvas.style.display = "none";
      inputCanvas.style.opacity = "1";
    }
  };

  try {
    const script = Array.from(parsed.scripts).find(item => item.textContent?.includes("class FallingIcarusGame"));
    if (!script?.textContent) throw new Error("Original game script is missing");
    new Function(patchOriginalScript(script.textContent))();
    window.__startIcarusOriginal?.();
    game = window.__icarus || null;
    if (!game) throw new Error("Original game did not initialize");
  } finally {
    window.addEventListener = originalWindowAdd;
    if (viewport && originalViewportAdd) viewport.addEventListener = originalViewportAdd;
  }

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  session = {
    dispose: () => {
      if (game) {
        game.destroyed = true;
        if (game.frameHandle) cancelAnimationFrame(game.frameHandle);
        game.sound?.setMusicActive(false);
        for (const track of Object.values(game.sound?.musicTracks || {}) as HTMLMediaElement[]) track?.pause();
        game.war?.next?.worker?.terminate();
      }
      renderer?.dispose();
      for (const dispose of disposers.splice(0)) dispose();
      delete window.__icarus;
      delete window.__icarus3D;
      delete window.__startIcarusOriginal;
      delete window.__gameProbe;
      delete (window as any).__ICARUS_STATIC_PREVIEW__;
      window.__GAME_READY__ = false;
    },
  };
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}
