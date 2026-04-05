import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName, SubtitleItem } from "../types";

const getAI = () => {
  const apiKey = process.env.GEMINI_API_KEY || "";
  return new GoogleGenAI({ apiKey });
};

export enum ErrorType {
  RATE_LIMIT = "RATE_LIMIT",
  INVALID_INPUT = "INVALID_INPUT",
  NETWORK_ERROR = "NETWORK_ERROR",
  INTERNAL_AI_ERROR = "INTERNAL_AI_ERROR",
  UNKNOWN = "UNKNOWN"
}

export class AppError extends Error {
  type: ErrorType;
  originalError: any;

  constructor(type: ErrorType, message: string, originalError?: any) {
    super(message);
    this.type = type;
    this.originalError = originalError;
    this.name = "AppError";
  }
}

async function retry<T>(fn: () => Promise<T>, maxRetries: number = 12, initialDelay: number = 5000): Promise<T> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      
      // Extract error message from various possible formats
      let errorStr = "";
      if (typeof error === 'string') {
        errorStr = error;
      } else if (error.message) {
        errorStr = error.message;
      } else if (error.error?.message) {
        errorStr = error.error.message;
      } else {
        try {
          errorStr = JSON.stringify(error);
        } catch (e) {
          errorStr = String(error);
        }
      }

      const isRateLimit = errorStr.includes("429") || 
                          errorStr.includes("RESOURCE_EXHAUSTED") ||
                          errorStr.includes("quota") ||
                          error.status === 429 ||
                          error.code === 429 ||
                          error.error?.code === 429;

      const isInternalError = errorStr.includes("500") || 
                              errorStr.includes("INTERNAL") || 
                              errorStr.includes("fetch") ||
                              error.status === 500 ||
                              error.code === 500 ||
                              error.error?.code === 500;
      
      const isInvalidInput = errorStr.includes("400") || 
                             errorStr.includes("INVALID_ARGUMENT") ||
                             error.status === 400 ||
                             error.code === 400;

      if (isInvalidInput) {
        throw new AppError(ErrorType.INVALID_INPUT, "Dữ liệu đầu vào không hợp lệ. Vui lòng kiểm tra lại văn bản hoặc file của bạn.", error);
      }

      const isRetryable = isRateLimit || isInternalError;
      
      if (!isRetryable || i === maxRetries - 1) {
        if (isRateLimit) {
          throw new AppError(ErrorType.RATE_LIMIT, "Hệ thống đang quá tải (Rate Limit). Vui lòng đợi một lát rồi thử lại.", error);
        }
        if (isInternalError) {
          throw new AppError(ErrorType.INTERNAL_AI_ERROR, "Lỗi hệ thống AI. Vui lòng thử lại sau ít phút.", error);
        }
        throw new AppError(ErrorType.UNKNOWN, `Đã xảy ra lỗi không xác định: ${errorStr}`, error);
      }
      
      // For rate limits, use a much longer delay to allow quota reset
      const baseDelay = isRateLimit ? 20000 : initialDelay;
      // Exponential backoff with jitter
      const delay = baseDelay * Math.pow(1.5, i) + (Math.random() * 3000); 
      
      console.warn(`Retrying after ${isRateLimit ? 'Rate Limit' : 'Error'}: ${errorStr}. Attempt ${i + 1}/${maxRetries}. Delay: ${Math.round(delay)}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export async function analyzeVoice(fileBase64: string, mimeType: string): Promise<{ description: string; ttsInstruction: string; suggestedBaseVoice?: VoiceName }> {
  return retry(async () => {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            {
              inlineData: {
                data: fileBase64,
                mimeType: mimeType,
              },
            },
            {
              text: `Hãy phân tích giọng nói trong đoạn video hoặc âm thanh này. 
              1. Mô tả chi tiết về giới tính, độ tuổi, tông giọng (trầm/bổng), tốc độ, cảm xúc và đặc điểm riêng biệt của người nói chính.
              2. Tạo một câu lệnh ngắn gọn (bằng tiếng Anh) để hướng dẫn một mô hình TTS bắt chước giọng nói này. Câu lệnh TTS nên tập trung vào các đặc điểm âm thanh như 'deep voice', 'high pitch', 'slow pace', 'emotional', 'raspy', v.v.
              3. Dựa trên giới tính và đặc điểm, hãy gợi ý một trong các giọng đọc sau làm nền tảng (base voice): 'Kore' (Nữ), 'Zephyr' (Nữ), 'Puck' (Nam), 'Charon' (Nam), 'Fenrir' (Nam).

              Trả về kết quả dưới dạng JSON với các trường: 
              - 'description': mô tả tiếng Việt
              - 'ttsInstruction': câu lệnh tiếng Anh
              - 'suggestedBaseVoice': tên giọng đọc gợi ý (Kore, Zephyr, Puck, Charon, hoặc Fenrir)`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

    try {
      const result = JSON.parse(response.text || "{}");
      return {
        description: result.description || "Không thể phân tích giọng nói.",
        ttsInstruction: result.ttsInstruction || "Speak naturally.",
        suggestedBaseVoice: result.suggestedBaseVoice as VoiceName,
      };
    } catch (e) {
      console.error("Failed to parse voice analysis:", e);
      return {
        description: "Lỗi khi phân tích giọng nói.",
        ttsInstruction: "Speak naturally.",
      };
    }
  });
}

export async function generateTTS(text: string, voice: VoiceName = 'Kore', style: string = 'Tự nhiên', voiceProfile?: { ttsInstruction: string }, languageCode: string = 'vi'): Promise<string> {
  const langName = languageCode === 'vi' ? 'Vietnamese' : (languageCode === 'en' ? 'English' : 'its native language');
  const styleInstruction = style === 'Tự nhiên' ? `Say clearly in ${langName}:` : `Say in ${langName} with a ${style} tone:`;
  const finalPrompt = voiceProfile ? text : `${styleInstruction} ${text}`;
  
  const systemInstruction = voiceProfile 
    ? `ADOPT THIS VOICE PROFILE IMMEDIATELY: ${voiceProfile.ttsInstruction}. 
       IGNORE YOUR DEFAULT TONE. 
       SPEAK IN ${langName.toUpperCase()} WITH THESE EXACT CHARACTERISTICS. 
       DO NOT READ THIS INSTRUCTION, ONLY THE PROVIDED TEXT.` 
    : undefined;

  return retry(async () => {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: finalPrompt }] }],
      config: {
        systemInstruction: systemInstruction,
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("Failed to generate audio data");
    }
    return base64Audio;
  });
}

export async function cleanTextWithAI(text: string): Promise<string> {
  return retry(async () => {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          text: `Hãy làm sạch và chuẩn hóa đoạn văn bản sau để chuẩn bị cho việc chuyển đổi Text-to-Speech (TTS). 
          Yêu cầu:
          1. Sửa lỗi chính tả và dấu câu nếu có.
          2. Chuẩn hóa các từ viết tắt hoặc ký hiệu đặc biệt (ví dụ: 'vn' -> 'Việt Nam', '&' -> 'và').
          3. Đảm bảo câu văn trôi chảy, tự nhiên.
          4. GIỮ NGUYÊN NGHĨA và KHÔNG thêm thắt nội dung mới.
          5. Chỉ trả về đoạn văn bản đã được làm sạch, không kèm theo lời giải thích.

          Văn bản cần làm sạch:
          ${text}`,
        },
      ],
    });

    return response.text || text;
  });
}

export async function detectLanguage(text: string): Promise<{ language: string; code: string }> {
  if (!text.trim() || text.length < 5) return { language: "Chưa xác định", code: "unknown" };
  
  return retry(async () => {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          text: `Hãy phát hiện ngôn ngữ của đoạn văn bản sau. 
          Trả về kết quả dưới dạng JSON với các trường:
          - 'language': tên ngôn ngữ bằng tiếng Việt (ví dụ: 'Tiếng Việt', 'Tiếng Anh', 'Tiếng Nhật')
          - 'code': mã ngôn ngữ ISO 639-1 (ví dụ: 'vi', 'en', 'ja')

          Văn bản cần phát hiện:
          ${text.substring(0, 500)}`,
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

    try {
      const result = JSON.parse(response.text || "{}");
      return {
        language: result.language || "Không xác định",
        code: result.code || "unknown",
      };
    } catch (e) {
      console.error("Failed to parse language detection:", e);
      return { language: "Không xác định", code: "unknown" };
    }
  });
}

export async function translateToVietnamese(text: string): Promise<string> {
  if (!text.trim()) return text;
  
  return retry(async () => {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          text: `Hãy dịch đoạn văn bản sau sang tiếng Việt một cách tự nhiên và chính xác nhất. 
          Chỉ trả về bản dịch, không kèm theo lời giải thích hay bất kỳ ký tự nào khác.

          Văn bản cần dịch:
          ${text}`,
        },
      ],
    });

    return response.text || text;
  });
}

export async function translateSrt(items: SubtitleItem[]): Promise<SubtitleItem[]> {
  if (items.length === 0) return items;

  const batchSize = 15; // Further reduced for maximum accuracy
  const translatedItems: SubtitleItem[] = items.map(item => ({ ...item }));
  const batches: SubtitleItem[][] = [];

  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }

  // Process batches in parallel with a concurrency limit of 2 for stability
  const concurrencyLimit = 2;
  for (let i = 0; i < batches.length; i += concurrencyLimit) {
    const currentBatches = batches.slice(i, i + concurrencyLimit);
    
    await Promise.all(currentBatches.map(async (batch, batchIdx) => {
      const batchOffset = (i + batchIdx) * batchSize;
      const textsToTranslate = batch.map(item => `[${item.index}] ${item.text}`).join('\n');

      const translatedMap = await retry(async () => {
        const ai = getAI();
        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [
            {
              text: `Hãy dịch các đoạn phụ đề sau sang tiếng Việt. 
              Yêu cầu BẮT BUỘC:
              1. Giữ nguyên mã số trong ngoặc vuông [x] ở đầu mỗi dòng.
              2. Mỗi dòng đầu vào PHẢI có một dòng đầu ra tương ứng với đúng mã số [x].
              3. Chỉ trả về bản dịch theo định dạng '[x] Nội dung dịch'.
              4. Tuyệt đối KHÔNG thêm bất kỳ lời giải thích, tiêu đề, hay mốc thời gian (00:00...) vào bản dịch.
              5. Dịch tự nhiên, trôi chảy, đúng chính tả tiếng Việt.
              6. KHÔNG gộp các dòng lại với nhau. Nếu dòng gốc ngắn, bản dịch cũng phải ngắn tương ứng.

              Danh sách cần dịch:
              ${textsToTranslate}`,
            },
          ],
        });

        const responseText = response.text || "";
        const map: Record<number, string> = {};
        const lines = responseText.split('\n').filter(l => l.trim());
        
        lines.forEach(line => {
          const match = line.match(/^\[(\d+)\]\s*(.*)/);
          if (match) {
            const index = parseInt(match[1]);
            const content = match[2].trim();
            // Sanity check: ensure we didn't accidentally get a timestamp or index as text
            if (content && !content.match(/^\d{2}:\d{2}:\d{2}/)) {
              map[index] = content;
            }
          }
        });
        return map;
      });

      // Update the items in the result array
      for (let j = 0; j < batch.length; j++) {
        const originalIndex = batchOffset + j;
        if (originalIndex >= translatedItems.length) continue;
        
        const itemIndex = batch[j].index;
        if (translatedMap[itemIndex]) {
          translatedItems[originalIndex].text = translatedMap[itemIndex];
        } else {
          // Fallback: if a specific index is missing or invalid, try to translate it individually
          try {
            const singleTranslated = await translateToVietnamese(batch[j].text);
            if (singleTranslated && !singleTranslated.match(/^\d{2}:\d{2}:\d{2}/)) {
              translatedItems[originalIndex].text = singleTranslated;
            }
          } catch (e) {
            console.warn(`Failed to translate item ${itemIndex} individually`, e);
          }
        }
      }
    }));
  }

  return translatedItems;
}

export function splitTextIntoChunks(text: string, maxChars: number = 1000): string[] {
  const chunks: string[] = [];
  let currentChunk = "";

  // Split by sentences (roughly)
  const sentences = text.split(/(?<=[.!?])\s+/);

  for (const sentence of sentences) {
    if ((currentChunk + sentence).length > maxChars) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = sentence;
    } else {
      currentChunk += " " + sentence;
    }
  }

  if (currentChunk) chunks.push(currentChunk.trim());
  return chunks;
}

export function parseSrt(srt: string): SubtitleItem[] {
  const items: SubtitleItem[] = [];
  const cleanSrt = srt.replace(/\r\n/g, '\n').trim();
  
  // Split by double newline (or more) to get potential blocks
  const blocks = cleanSrt.split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(l => l !== '');
    if (lines.length < 2) continue;

    let index = -1;
    let timeLine = "";
    let textLines: string[] = [];

    // Robust timestamp detection
    const timeRegex = /(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/;
    let timeIndex = -1;
    
    for (let i = 0; i < lines.length; i++) {
      if (timeRegex.test(lines[i])) {
        timeIndex = i;
        break;
      }
    }

    if (timeIndex !== -1) {
      timeLine = lines[timeIndex];
      // Index is usually the line before the timestamp
      if (timeIndex > 0) {
        index = parseInt(lines[timeIndex - 1]);
      }
      // Text is everything after the timestamp
      textLines = lines.slice(timeIndex + 1);
      
      const timeMatch = timeLine.match(timeRegex);
      if (timeMatch) {
        items.push({
          index: isNaN(index) || index === -1 ? items.length + 1 : index,
          startTime: timeMatch[1],
          endTime: timeMatch[2],
          text: textLines.join(' ').trim()
        });
      }
    }
  }
  return items;
}

export function srtTimeToSeconds(time: string): number {
  const [hms, ms] = time.split(',');
  const [h, m, s] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + s + parseInt(ms) / 1000;
}

export function createSilence(durationSeconds: number, sampleRate: number = 24000): Uint8Array {
  const numSamples = Math.max(0, Math.floor(durationSeconds * sampleRate));
  return new Uint8Array(numSamples * 2); // 16-bit = 2 bytes per sample
}

export function combineAudioWithTiming(items: { text: string; audioBase64: string; startTime: number }[]): Blob {
  const chunks: Uint8Array[] = [];
  let currentPos = 0;

  // Sort by start time
  const sorted = [...items].sort((a, b) => a.startTime - b.startTime);

  for (const item of sorted) {
    if (!item.audioBase64) continue;

    // Add silence if there's a gap
    if (item.startTime > currentPos) {
      chunks.push(createSilence(item.startTime - currentPos));
      currentPos = item.startTime;
    }

    const audioData = base64ToUint8Array(item.audioBase64);
    chunks.push(audioData);
    
    // Update current position based on where we actually started
    const duration = audioData.length / (24000 * 2);
    currentPos += duration;
  }

  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  if (totalLength === 0) return new Blob([], { type: 'audio/wav' });

  const header = createWavHeader(totalLength);
  return new Blob([header, ...chunks], { type: 'audio/wav' });
}

export async function adjustAudioDuration(audioBase64: string, targetDuration: number): Promise<string> {
  if (targetDuration <= 0) return audioBase64;

  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  const audioData = base64ToUint8Array(audioBase64);
  
  // Create a temporary WAV to decode
  const wavHeader = createWavHeader(audioData.length, 24000);
  const wavBlob = new Blob([wavHeader, audioData], { type: 'audio/wav' });
  const arrayBuffer = await wavBlob.arrayBuffer();
  
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const actualDuration = audioBuffer.duration;
    
    // If the difference is negligible, don't adjust
    if (Math.abs(actualDuration - targetDuration) < 0.1) return audioBase64;

    const playbackRate = actualDuration / targetDuration;
    
    // Limit playback rate to avoid extreme distortion (0.5x to 2.5x)
    const safePlaybackRate = Math.max(0.5, Math.min(2.5, playbackRate));
    
    const offlineCtx = new OfflineAudioContext(
      audioBuffer.numberOfChannels,
      Math.floor(targetDuration * audioBuffer.sampleRate),
      audioBuffer.sampleRate
    );
    
    const source = offlineCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = safePlaybackRate;
    source.connect(offlineCtx.destination);
    source.start(0);
    
    const renderedBuffer = await offlineCtx.startRendering();
    const channelData = renderedBuffer.getChannelData(0);
    const pcmData = new Int16Array(channelData.length);
    
    for (let i = 0; i < channelData.length; i++) {
      const s = Math.max(-1, Math.min(1, channelData[i]));
      pcmData[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    
    const uint8Array = new Uint8Array(pcmData.buffer);
    let binary = '';
    const len = uint8Array.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(uint8Array[i]);
    }
    return btoa(binary);
  } catch (e) {
    console.error("Error adjusting audio duration:", e);
    return audioBase64;
  } finally {
    await audioCtx.close();
  }
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBlob(base64: string, mimeType: string = 'audio/pcm'): Blob {
  const bytes = base64ToUint8Array(base64);
  return new Blob([bytes], { type: mimeType });
}

// Helper to create a WAV header for PCM data (24kHz, 16-bit, mono)
export function createWavHeader(dataLength: number, sampleRate: number = 24000): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);

  // RIFF identifier
  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + dataLength, true); // file size - 8
  view.setUint32(8, 0x57415645, false); // "WAVE"

  // fmt chunk
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true); // length of fmt chunk
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true); // sample rate
  view.setUint32(28, sampleRate * 2, true); // byte rate (sampleRate * channels * bytesPerSample)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample

  // data chunk
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, dataLength, true); // length of data chunk

  return new Uint8Array(header);
}

export function combineAudioChunks(base64Chunks: string[]): Blob {
  const blobs = base64Chunks.map(b => base64ToBlob(b));
  const totalLength = blobs.reduce((acc, b) => acc + b.size, 0);
  const header = createWavHeader(totalLength);
  
  return new Blob([header, ...blobs], { type: 'audio/wav' });
}
