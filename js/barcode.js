(function (root) {
  let stream = null;
  let running = false;

  async function start(video, onDetected, onUnavailable) {
    if (!("BarcodeDetector" in root) || !navigator.mediaDevices?.getUserMedia) {
      onUnavailable();
      return;
    }
    const detector = new root.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream;
    await video.play();
    running = true;
    const detect = async () => {
      if (!running) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          onDetected(codes[0].rawValue);
          stop();
          return;
        }
      } catch (error) {
        stop();
        throw error;
      }
      root.requestAnimationFrame(detect);
    };
    root.requestAnimationFrame(detect);
  }

  function stop() {
    running = false;
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }
  }

  root.StockBarcode = { start, stop };
})(globalThis);
