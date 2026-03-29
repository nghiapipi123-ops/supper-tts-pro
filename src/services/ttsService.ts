import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName, SubtitleItem } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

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
      
      const isRetryable = isRateLimit || isInternalError;
      
      if (!isRetryable || i === maxRetries - 1) throw error;
      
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

export async function analyzeVoice(fileBase64: string, mimeType: string): Promise<{ description: string; ttsInstruction: string }> {
  return retry(async () => {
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
              text: "Hãy phân tích giọng nói trong đoạn video hoặc âm thanh này. Mô tả chi tiết về giới tính, độ tuổi, tông giọng (trầm/bổng), tốc độ, cảm xúc và đặc điểm riêng biệt của người nói chính. Sau đó, hãy tạo một câu lệnh ngắn gọn (bằng tiếng Anh) để hướng dẫn một mô hình TTS bắt chước giọng nói này. Câu lệnh TTS nên tập trung vào các đặc điểm âm thanh như 'deep voice', 'high pitch', 'slow pace', 'emotional', 'raspy', v.v. Trả về kết quả dưới dạng JSON với hai trường: 'description' (mô tả tiếng Việt) và 'ttsInstruction' (câu lệnh tiếng Anh).",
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

export async function generateTTS(text: string, voice: VoiceName = 'Kore', style: string = 'Tự nhiên', voiceProfile?: { ttsInstruction: string }): Promise<string> {
  let styleInstruction = style === 'Tự nhiên' ? 'Say clearly in Vietnamese:' : `Say in Vietnamese with a ${style} tone:`;
  
  if (voiceProfile) {
    styleInstruction = `Mimic this voice profile: ${voiceProfile.ttsInstruction}. Say in Vietnamese:`;
  }

  const finalInstruction = styleInstruction;

  return retry(async () => {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `${finalInstruction} ${text}` }] }],
      config: {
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
  // Normalize line endings and split by double newline (or similar)
  const blocks = srt.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(l => l !== '');
    if (lines.length >= 3) {
      // Line 0: Index
      const index = parseInt(lines[0]);
      // Line 1: Timestamps
      const timeMatch = lines[1].match(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/);
      
      if (timeMatch && !isNaN(index)) {
        // Remaining lines: Text
        const text = lines.slice(2).join(' ');
        items.push({
          index,
          startTime: timeMatch[1],
          endTime: timeMatch[2],
          text: text.trim()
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

function base64ToUint8Array(base64: string): Uint8Array {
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
