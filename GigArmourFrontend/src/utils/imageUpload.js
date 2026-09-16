export const readAndCompressImage = (file, maxSize = 320, quality = 0.85) =>
  new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please choose a valid image file"));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error("Image must be smaller than 8 MB"));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Unable to read image"));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Failed to load file"));
    reader.readAsDataURL(file);
  });
