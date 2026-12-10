const scriptPromises = new Map();

export function loadScript(src, isReady = () => false) {
  if (isReady()) return Promise.resolve();

  const absoluteUrl = new URL(src, window.location.href).href;
  if (scriptPromises.has(absoluteUrl)) return scriptPromises.get(absoluteUrl);

  const existing = [...document.scripts].find((script) => script.src === absoluteUrl);
  if (existing?.dataset.loaded === "true") {
    return Promise.reject(new Error(`Script loaded without its expected API: ${src}`));
  }

  const script = existing || document.createElement("script");
  const promise = new Promise((resolve, reject) => {
    script.addEventListener("load", () => {
      script.dataset.loaded = "true";
      resolve();
    }, { once: true });
    script.addEventListener("error", () => {
      if (!existing) script.remove();
      scriptPromises.delete(absoluteUrl);
      reject(new Error(`Unable to load script: ${src}`));
    }, { once: true });
  });

  scriptPromises.set(absoluteUrl, promise);
  if (!existing) {
    script.src = src;
    script.async = true;
    document.head.appendChild(script);
  }
  return promise;
}

export default loadScript;
