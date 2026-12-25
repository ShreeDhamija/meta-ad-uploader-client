// Uploading a reference ad (swipe file, and the video picker in Generate).
// An image goes in one request. A video is cut into parts that go straight to
// storage, a few at a time: a part that fails is sent again on its own, so a
// dropped connection never restarts the whole file.
import { creativeApi } from "@/lib/creativeApi";

const MB = 1024 * 1024;
// The service enforces the same limits (creative-service routes/inspo.ts).
export const MAX_IMAGE_BYTES = 15 * MB;
export const MAX_VIDEO_BYTES = 100 * MB;
export const UPLOAD_LIMITS = "Images up to 15 MB, videos up to 100 MB";
export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v";

const VIDEO_TYPES = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v" };
const PARTS_AT_ONCE = 3;
const TRIES = 5;
/** A part still going after this long is stuck, and is sent again. */
const PART_TIMEOUT_MS = 4 * 60_000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Worth another try: no answer at all, or trouble on the server's side. */
const passing = (error) => !error.status || error.status >= 500 || error.status === 408 || error.status === 429;

async function withRetries(run) {
  for (let attempt = 1; ; attempt += 1) {
    try { return await run(); } catch (error) {
      if (attempt >= TRIES || !passing(error)) throw error;
      await wait(Math.min(1000 * 2 ** (attempt - 1), 10_000) * (0.75 + Math.random() / 2));
    }
  }
}

/** What a picked file is, and why it cannot be used (null when it can). */
export function checkReferenceFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  // Some systems give a .mov or .m4v no type at all.
  const video = file.type.startsWith("video/") || (!file.type && VIDEO_TYPES[ext]);
  if (video) {
    const contentType = Object.values(VIDEO_TYPES).includes(file.type) ? file.type : VIDEO_TYPES[ext];
    const problem = !contentType ? "use MP4, MOV or WebM" : !file.size ? "empty file" : file.size > MAX_VIDEO_BYTES ? "over the 100 MB video limit" : null;
    return { fileType: "video", contentType, problem };
  }
  if (file.type.startsWith("image/")) {
    return { fileType: "image", contentType: file.type, problem: !file.size ? "empty file" : file.size > MAX_IMAGE_BYTES ? "over the 15 MB image limit" : null };
  }
  return { fileType: null, contentType: null, problem: "not an image or video" };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("could not be read"));
    reader.readAsDataURL(file);
  });
}

// Whether the storage bucket takes requests from this page: unknown until the
// first part. Where it does not, parts go through the service instead.
let direct = null;

async function putDirect(url, blob) {
  const response = await fetch(url, { method: "PUT", body: blob, signal: AbortSignal.timeout(PART_TIMEOUT_MS) });
  if (response.ok) return;
  const error = new Error("Storage did not accept part of the video");
  // An expired link answers 403: the next try asks for a new one.
  error.status = response.status === 403 ? 503 : response.status;
  throw error;
}

async function sendPart(upload, partNumber, blob) {
  const viaService = () => creativeApi.putInspoPart({ ...upload, partNumber }, blob, AbortSignal.timeout(PART_TIMEOUT_MS));
  if (direct === false) return viaService();
  const { urls } = await creativeApi.signInspoParts({ ...upload, partNumbers: [partNumber] });
  try {
    await putDirect(urls[partNumber], blob);
    direct = true;
    return undefined;
  } catch (error) {
    // A refused origin and a dropped connection look the same from here. If the
    // service can take the part when storage could not, it is the origin.
    if (direct || error.name === "TimeoutError") throw error;
    await viaService();
    if (direct === null) direct = false;
    return undefined;
  }
}

async function uploadVideo(file, contentType, details, onProgress) {
  const { clientId } = details;
  const { partSize, ...started } = await withRetries(() => creativeApi.startInspoUpload({ clientId, contentType, size: file.size }));
  const upload = { clientId, ...started };
  const count = Math.ceil(file.size / partSize);
  let next = 1;
  let sent = 0;
  let failed = false;
  const worker = async () => {
    while (next <= count && !failed) {
      const partNumber = next;
      next += 1;
      const blob = file.slice((partNumber - 1) * partSize, partNumber * partSize);
      try { await withRetries(() => sendPart(upload, partNumber, blob)); } catch (error) { failed = true; throw error; }
      sent += blob.size;
      onProgress?.(sent / file.size);
    }
  };
  try {
    // The first part goes alone: it settles how the rest are sent.
    if (direct === null) {
      const blob = file.slice(0, partSize);
      next = 2;
      await withRetries(() => sendPart(upload, 1, blob));
      sent = blob.size;
      onProgress?.(sent / file.size);
    }
    await Promise.all(Array.from({ length: PARTS_AT_ONCE }, worker));
    return await withRetries(() => creativeApi.completeInspoUpload({ ...details, ...upload, size: file.size, fileName: file.name }));
  } catch (error) {
    creativeApi.abortInspoUpload(upload).catch(() => {});
    throw error;
  }
}

/**
 * Upload one file that passed checkReferenceFile. `details`: { clientId, productId, source, aiSelections }.
 * Answers { fileId, jobId, fileType, error? } once the file is stored; its analysis runs in that job.
 */
export async function uploadReference(file, details, onProgress) {
  const { fileType, contentType } = checkReferenceFile(file);
  if (fileType === "video") return uploadVideo(file, contentType, details, onProgress);
  return creativeApi.uploadInspo({ ...details, fileName: file.name, fileType, dataBase64: await readAsDataUrl(file) });
}

/** Wait until an uploaded file is analyzed. `isLive` stops the wait when the page has moved on. */
export async function waitForReference(clientId, fileId, isLive = () => true) {
  const until = Date.now() + 10 * 60_000;
  while (isLive() && Date.now() < until) {
    await wait(4000);
    const { analysisStatus } = await withRetries(() => creativeApi.getInspoFile(clientId, fileId));
    if (analysisStatus === "analyzed") return;
    if (analysisStatus === "failed") throw new Error("The video was saved, but its analysis failed. Open it in the swipe file to try again.");
  }
  if (isLive()) throw new Error("The analysis is taking longer than usual. The video will be under Uploads once it is ready.");
}
