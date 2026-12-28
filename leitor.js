// Leitor de QR Code dentro do jogo: quem instalou entra na sala sem ir para o navegador.
/** Código da sala que está no link do QR Code, ou null se ele não for de uma sala. */
export const codigoDe = (texto) => texto.match(/[?&]sala=([a-z0-9]{4})(?![a-z0-9])/i)?.[1].toUpperCase() ?? null;

export const temCamera = () => !!navigator.mediaDevices?.getUserMedia;

// O leitor do navegador quando existe (Android); senão, a jsQR, baixada só nesta hora (iPhone e iPad).
async function escolherLeitor() {
  try {
    if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('qr_code')) {
      const d = new BarcodeDetector({ formats: ['qr_code'] });
      return async (video) => (await d.detect(video))[0]?.rawValue;
    }
  } catch { /* o navegador anuncia o recurso, mas não funciona: usa a jsQR */ }
  await import('./jsqr.js');
  const tela = document.createElement('canvas'), lapis = tela.getContext('2d', { willReadFrequently: true });
  return (video) => {
    const escala = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    tela.width = video.videoWidth * escala; tela.height = video.videoHeight * escala;
    lapis.drawImage(video, 0, 0, tela.width, tela.height);
    const { data, width, height } = lapis.getImageData(0, 0, tela.width, tela.height);
    return self.jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data;
  };
}

/** Mostra a câmera em `video` e chama `aoLer` com cada texto lido, até ele devolver true. Devolve a função que desliga a câmera. `vale` diz se quem pediu ainda espera por ela. */
export async function ler(video, aoLer, vale) {
  const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  let ligado = true;
  const desligar = () => { ligado = false; if (video.srcObject === camera) video.srcObject = null; for (const t of camera.getTracks()) t.stop(); };
  try {
    const decifrar = await escolherLeitor();
    if (!vale()) { desligar(); return desligar; }
    video.srcObject = camera;
    await video.play();
    (async () => {
      while (ligado) {
        const texto = video.videoWidth ? await Promise.resolve(decifrar(video)).catch(() => null) : null;
        if (ligado && texto && aoLer(texto)) return desligar();
        await new Promise((r) => setTimeout(r, 150));
      }
    })();
  } catch (e) { desligar(); throw e; }
  return desligar;
}
